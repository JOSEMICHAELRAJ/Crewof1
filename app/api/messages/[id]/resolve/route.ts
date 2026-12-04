import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { conflict, handleRouteError, LIMITS, notFound, optionalString, readJsonBody } from '@/lib/validate';

// POST /api/messages/:id/resolve — body { note?: string }
// Marks an escalated message as handled by the freelancer. No trust change.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readJsonBody(req, { optional: true });
    const note = optionalString(body, 'note', { maxLength: LIMITS.MAX_NOTE_LENGTH, allowEmpty: true });

    const message = await prisma.message.findUnique({ where: { id } });
    if (!message) throw notFound('Message not found');
    if (message.status !== 'escalated') {
      throw conflict(`Only escalated messages can be resolved (this one is "${message.status}")`);
    }

    const { count } = await prisma.message.updateMany({
      where: { id, status: 'escalated' },
      data: { status: 'resolved', resolvedAt: new Date(), resolutionNote: note ? note : null },
    });
    if (count === 0) throw conflict('Message was already resolved');

    const updated = await prisma.message.findUniqueOrThrow({ where: { id } });
    return NextResponse.json(updated);
  } catch (err) {
    return handleRouteError(err, '[POST /api/messages/:id/resolve]', 'Failed to resolve message');
  }
}
