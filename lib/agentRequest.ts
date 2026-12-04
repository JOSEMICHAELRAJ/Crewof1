// Shared loading/validation for routes that run the agent (agent/draft, simulate-reply).
import { prisma } from './prisma';
import type { NegotiationTerms } from './agent';
import type { Decision } from './types';
import { badRequest, conflict, LIMITS, notFound, optionalNumber, requireString, type Body } from './validate';

export async function loadAgentTarget(body: Body) {
  const clientId = requireString(body, 'clientId');
  const invoiceId = requireString(body, 'invoiceId');

  const [client, invoice] = await Promise.all([
    prisma.client.findUnique({ where: { id: clientId }, include: { freelancer: true } }),
    prisma.invoice.findUnique({ where: { id: invoiceId } }),
  ]);
  if (!client) throw notFound('Client not found');
  if (!invoice) throw notFound('Invoice not found');
  if (invoice.clientId !== client.id) throw badRequest('Invoice does not belong to this client');
  if (invoice.status === 'paid') throw conflict('Invoice is already paid');

  return { client, invoice };
}

export function readNegotiationTerms(body: Body): NegotiationTerms {
  return {
    requestedDiscountPct: optionalNumber(body, 'requestedDiscountPct', { min: 0, max: LIMITS.MAX_DISCOUNT_PCT }),
    requestedDelayDays: optionalNumber(body, 'requestedDelayDays', { min: 0, max: LIMITS.MAX_DELAY_DAYS, integer: true }),
  };
}

/** Fields persisted on the agent's Message row for a decision. */
export function decisionMessageFields(decision: Decision) {
  return decision.action === 'ESCALATE'
    ? { status: 'escalated', content: decision.reason, escalationReason: decision.reason }
    : {
        status: decision.action === 'AUTO_SEND' ? 'auto_sent' : 'drafted',
        content: decision.draftedMessage,
        escalationReason: null,
      };
}
