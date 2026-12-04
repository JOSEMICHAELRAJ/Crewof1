import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { TRUST_DELTAS } from '@/lib/trustLadder';
import { applyTrustDeltaWithCourt, type TrustOutcome } from '@/lib/trustCourt';
import { conflict, handleRouteError, notFound } from '@/lib/validate';

// POST /api/invoices/:id/mark-paid — no body. Returns { invoice, trust }.
// If the agent took part in collecting this invoice, the payment is a positive outcome for trust.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const invoice = await prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw notFound('Invoice not found');
    if (invoice.status === 'paid') throw conflict('Invoice is already paid');

    const { count } = await prisma.invoice.updateMany({
      where: { id, status: { not: 'paid' } },
      data: { status: 'paid', amountPaid: invoice.amount, paidAt: new Date() },
    });
    if (count === 0) throw conflict('Invoice is already paid');
    const updated = await prisma.invoice.findUniqueOrThrow({ where: { id } });

    const agentMessage = await prisma.message.findFirst({
      where: { invoiceId: id, sender: 'agent' },
      select: { id: true },
    });

    let trust: TrustOutcome | null = null;
    if (agentMessage) {
      trust = await applyTrustDeltaWithCourt(
        invoice.clientId,
        TRUST_DELTAS.POSITIVE_OUTCOME,
        'invoice paid after agent follow-up'
      );
    }

    return NextResponse.json({ invoice: updated, trust });
  } catch (err) {
    return handleRouteError(err, '[POST /api/invoices/:id/mark-paid]', 'Failed to mark invoice paid');
  }
}
