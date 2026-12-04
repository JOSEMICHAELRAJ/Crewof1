import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { classifySituation, decideAction } from '@/lib/agent';
import { decisionMessageFields, loadAgentTarget, readNegotiationTerms } from '@/lib/agentRequest';
import { handleRouteError, LIMITS, optionalEnum, optionalString, readJsonBody, SITUATION_TYPES } from '@/lib/validate';

// POST /api/agent/draft
// body { clientId, invoiceId, situationType?, clientMessage?, requestedDiscountPct?, requestedDelayDays? }
export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    const { client, invoice } = await loadAgentTarget(body);
    const clientMessage = optionalString(body, 'clientMessage', { maxLength: LIMITS.MAX_MESSAGE_LENGTH });
    const terms = readNegotiationTerms(body);
    const situationType =
      optionalEnum(body, 'situationType', SITUATION_TYPES) ?? classifySituation(clientMessage, client.freelancer);

    const decision = await decideAction(client, client.freelancer, invoice, situationType, clientMessage, terms);

    const message = await prisma.message.create({
      data: {
        invoiceId: invoice.id,
        clientId: client.id,
        sender: 'agent',
        situationType,
        ...decisionMessageFields(decision),
      },
    });

    return NextResponse.json({ message, decision, situationType });
  } catch (err) {
    return handleRouteError(err, '[POST /api/agent/draft]', 'Failed to draft message');
  }
}
