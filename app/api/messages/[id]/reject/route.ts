import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { applyTrustDelta, TRUST_DELTAS } from '@/lib/trustLadder';
import { conflict, handleRouteError, notFound } from '@/lib/validate';

// POST /api/messages/:id/reject — no body
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const message = await prisma.message.findUnique({ where: { id } });
    if (!message) throw notFound('Message not found');
    if (message.status !== 'drafted') {
      throw conflict(`Only drafted messages can be rejected (this one is "${message.status}")`);
    }

    // Update status BEFORE the trust delta so evidence counts include this rejection.
    const { count } = await prisma.message.updateMany({
      where: { id, status: 'drafted' },
      data: { status: 'rejected' },
    });
    if (count === 0) throw conflict('Message was already handled');
    const updatedMessage = await prisma.message.findUniqueOrThrow({ where: { id } });

    // Negative deltas never trigger a promotion hearing, so no court here.
    const trust = await applyTrustDelta(message.clientId, TRUST_DELTAS.REJECTED, 'rejected by freelancer', message.id);

    return NextResponse.json({ message: updatedMessage, ...trust });
  } catch (err) {
    return handleRouteError(err, '[POST /api/messages/:id/reject]', 'Failed to reject message');
  }
}
