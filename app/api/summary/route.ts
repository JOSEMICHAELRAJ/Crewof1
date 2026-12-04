import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleRouteError } from '@/lib/validate';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// GET /api/summary — dashboard totals
export async function GET() {
  try {
    const now = new Date();
    const [openInvoices, draftedCount, escalatedCount, autoSentThisWeek, clientCount] = await Promise.all([
      prisma.invoice.findMany({
        where: { status: { notIn: ['paid', 'draft'] } },
        select: { amount: true, amountPaid: true, dueDate: true },
      }),
      prisma.message.count({ where: { status: 'drafted' } }),
      prisma.message.count({ where: { status: 'escalated' } }),
      prisma.message.count({
        where: { status: 'auto_sent', createdAt: { gte: new Date(now.getTime() - WEEK_MS) } },
      }),
      prisma.client.count(),
    ]);

    let outstanding = 0;
    let overdueAmount = 0;
    let overdueCount = 0;
    for (const inv of openInvoices) {
      const remaining = Math.max(0, inv.amount - inv.amountPaid);
      outstanding += remaining;
      if (inv.dueDate < now && remaining > 0) {
        overdueAmount += remaining;
        overdueCount++;
      }
    }

    return NextResponse.json({
      outstanding: round2(outstanding),
      overdueAmount: round2(overdueAmount),
      overdueCount,
      draftedCount,
      escalatedCount,
      autoSentThisWeek,
      clientCount,
    });
  } catch (err) {
    return handleRouteError(err, '[GET /api/summary]', 'Failed to compute summary');
  }
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
