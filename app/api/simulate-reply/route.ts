import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { classifySituation, decideAction } from '@/lib/agent';
import { decisionMessageFields, loadAgentTarget, readNegotiationTerms } from '@/lib/agentRequest';
import { handleRouteError, LIMITS, readJsonBody, requireString } from '@/lib/validate';

// POST /api/simulate-reply
// body { clientId, invoiceId, content, requestedDiscountPct?, requestedDelayDays? }
export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    const content = requireString(body, 'content', { maxLength: LIMITS.MAX_MESSAGE_LENGTH });
    const { client, invoice } = await loadAgentTarget(body);
    const terms = readNegotiationTerms(body);

    const situationType = classifySituation(content, client.freelancer);
    // Decide first: if the LLM call fails we don't leave an orphaned client message behind.
    const decision = await decideAction(client, client.freelancer, invoice, situationType, content, terms);

    // Explicit timestamps keep thread order stable (client message, then agent reply).
    const receivedAt = new Date();
    const repliedAt = new Date(receivedAt.getTime() + 1);
    const [clientMessage, agentMessage] = await prisma.$transaction([
      prisma.message.create({
        data: { invoiceId: invoice.id, clientId: client.id, sender: 'client', content, status: 'received', situationType, createdAt: receivedAt },
      }),
      prisma.message.create({
        data: {
          invoiceId: invoice.id,
          clientId: client.id,
          sender: 'agent',
          situationType,
          createdAt: repliedAt,
          ...decisionMessageFields(decision),
        },
      }),
    ]);

    return NextResponse.json({ clientMessage, agentMessage, decision, situationType });
  } catch (err) {
    return handleRouteError(err, '[POST /api/simulate-reply]', 'Failed to process reply');
  }
}
