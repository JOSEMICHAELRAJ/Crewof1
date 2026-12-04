import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { TRUST_DELTAS } from '@/lib/trustLadder';
import { applyTrustDeltaWithCourt } from '@/lib/trustCourt';
import { conflict, handleRouteError, LIMITS, notFound, optionalString, readJsonBody } from '@/lib/validate';

// POST /api/messages/:id/approve — body { editedContent?: string }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readJsonBody(req, { optional: true });
    const editedContent = optionalString(body, 'editedContent', { maxLength: LIMITS.MAX_MESSAGE_LENGTH });

    const message = await prisma.message.findUnique({ where: { id } });
    if (!message) throw notFound('Message not found');
    if (message.status !== 'drafted') {
      throw conflict(`Only drafted messages can be approved (this one is "${message.status}")`);
    }

    const wasEdited = editedContent !== undefined && editedContent !== message.content.trim();
    const newStatus = wasEdited ? 'approved_edited' : 'approved_unedited';
    const delta = wasEdited ? TRUST_DELTAS.APPROVED_EDITED : TRUST_DELTAS.APPROVED_UNEDITED;

    // Conditional update guards against double-approval races.
    // Update status BEFORE the trust delta so court evidence counts include this approval.
    const { count } = await prisma.message.updateMany({
      where: { id, status: 'drafted' },
      data: { status: newStatus, content: wasEdited ? editedContent : message.content },
    });
    if (count === 0) throw conflict('Message was already handled');
    const updatedMessage = await prisma.message.findUniqueOrThrow({ where: { id } });

    const trust = await applyTrustDeltaWithCourt(
      message.clientId,
      delta,
      wasEdited ? 'approved with edits' : 'approved unedited',
      message.id
    );

    return NextResponse.json({ message: updatedMessage, ...trust });
  } catch (err) {
    return handleRouteError(err, '[POST /api/messages/:id/approve]', 'Failed to approve message');
  }
}
