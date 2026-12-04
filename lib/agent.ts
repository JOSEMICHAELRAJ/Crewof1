import { chat } from './llm';
import type { Decision, SituationType } from './types';

export type { Decision, SituationType };

// ---------- TYPES ----------

interface ClientContext {
  id: string;
  name: string;
  autonomyLevel: number; // 0 | 1 | 2 (stored as Int)
  toneOverride: string | null;
  maxDiscountPctOverride: number | null;
  maxDelayDaysOverride: number | null;
}

interface FreelancerContext {
  name: string;
  defaultTone: string;
  defaultMaxDiscountPct: number;
  defaultMaxDelayDays: number;
  escalationKeywords: string; // comma-separated
}

interface InvoiceContext {
  id: string;
  amount: number;
  amountPaid: number;
  dueDate: Date;
  description: string;
}

export interface NegotiationTerms {
  requestedDiscountPct?: number;
  requestedDelayDays?: number;
}

// ---------- SYSTEM PROMPT ----------

function buildSystemPrompt(tone: string): string {
  return `You are "Collect," an AI assistant that helps freelancers get paid without damaging their client relationships. You write messages ON BEHALF OF the freelancer, in first person, as if the freelancer wrote it themselves.

Core behavioral rules:
- Always assume good faith from the client. Never accuse, guilt-trip, or use aggressive/threatening language.
- Escalate firmness gradually. A first reminder should be light and friendly. A second follow-up can be a bit more direct. Never jump straight to a firm tone unless explicitly told this is a later-stage message.
- When negotiating a delay or partial payment, always try to secure something concrete — a specific new date or a specific partial amount — never accept an open-ended "whenever works."
- Keep messages short. 3-5 sentences max. This is a message between two people who know each other, not a formal notice.
- Sign off naturally (e.g. "Thanks so much," or "Appreciate it,") — never sound like a collections agency or automated system.
- Tone for this message should be: ${tone}.

Output ONLY the message text. No preamble, no explanation, no quotation marks around it.`;
}

// ---------- SITUATION CLASSIFICATION ----------

export function parseKeywords(raw: string): string[] {
  return raw
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
}

/** First escalation keyword found in the message (case-insensitive substring match), or null. */
export function findEscalationKeyword(
  clientMessage: string | undefined,
  freelancer: Pick<FreelancerContext, 'escalationKeywords'>
): string | null {
  if (!clientMessage) return null;
  const lower = clientMessage.toLowerCase();
  return parseKeywords(freelancer.escalationKeywords).find((kw) => lower.includes(kw)) ?? null;
}

const NEGOTIATION_SIGNALS = [
  'partial', 'delay', 'later', 'next month', 'discount', 'extension', 'installment', 'instalment',
  'more time', 'extra time', 'split', 'postpone',
];

export function classifySituation(
  clientMessage: string | undefined,
  freelancer: Pick<FreelancerContext, 'escalationKeywords'>
): SituationType {
  if (!clientMessage) return 'routine';
  if (findEscalationKeyword(clientMessage, freelancer)) return 'dispute';

  const lower = clientMessage.toLowerCase();
  if (NEGOTIATION_SIGNALS.some((sig) => lower.includes(sig))) return 'negotiation';
  // A concrete ask ("in two weeks", "15% off") is a negotiation even without a signal word.
  const terms = extractNegotiationTerms(clientMessage);
  return terms.requestedDelayDays !== undefined || terms.requestedDiscountPct !== undefined ? 'negotiation' : 'routine';
}

// ---------- NEGOTIATION TERM EXTRACTION ----------

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30,
};
const UNIT_DAYS: Record<string, number> = { day: 1, week: 7, month: 30 };

/**
 * Best-effort extraction of requested discount / delay from a client's message,
 * so boundary checks have something concrete to work with. Takes the largest value mentioned.
 */
export function extractNegotiationTerms(clientMessage: string | undefined): NegotiationTerms {
  if (!clientMessage) return {};
  const lower = clientMessage.toLowerCase();
  const terms: NegotiationTerms = {};

  if (/discount|\boff\b|reduc|knock|lower the/.test(lower)) {
    const pcts = [...lower.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent)/g)].map((m) => parseFloat(m[1]));
    if (pcts.length) terms.requestedDiscountPct = Math.max(...pcts);
  }

  const delays: number[] = [];
  const numberPattern = `(\\d+|${Object.keys(NUMBER_WORDS).join('|')})`;
  const re = new RegExp(`\\b${numberPattern}\\s*(?:more\\s+|extra\\s+|additional\\s+)?(day|week|month)s?\\b`, 'g');
  for (const m of lower.matchAll(re)) {
    const n = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : NUMBER_WORDS[m[1]];
    if (n !== undefined) delays.push(n * UNIT_DAYS[m[2]]);
  }
  if (delays.length === 0 && lower.includes('next month')) delays.push(30);
  if (delays.length) terms.requestedDelayDays = Math.max(...delays);

  return terms;
}

/** Human-readable description of the first boundary breached by the terms, or null if within bounds. */
export function findBoundaryBreach(
  client: ClientContext,
  freelancer: FreelancerContext,
  terms: NegotiationTerms
): string | null {
  const maxDiscount = client.maxDiscountPctOverride ?? freelancer.defaultMaxDiscountPct;
  const maxDelay = client.maxDelayDaysOverride ?? freelancer.defaultMaxDelayDays;

  if (terms.requestedDiscountPct !== undefined && terms.requestedDiscountPct > maxDiscount) {
    return `Requested discount of ${terms.requestedDiscountPct}% exceeds the ${maxDiscount}% maximum`;
  }
  if (terms.requestedDelayDays !== undefined && terms.requestedDelayDays > maxDelay) {
    return `Requested delay of ${terms.requestedDelayDays} days exceeds the ${maxDelay}-day maximum`;
  }
  return null;
}

// ---------- MESSAGE GENERATION (builds prompt from real data) ----------

function daysOverdue(dueDate: Date): number {
  const diffMs = Date.now() - new Date(dueDate).getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export async function generateAgentMessage(
  client: ClientContext,
  freelancer: FreelancerContext,
  invoice: InvoiceContext,
  situationType: SituationType,
  clientMessage?: string
): Promise<string> {
  const tone = client.toneOverride ?? freelancer.defaultTone;
  const systemPrompt = buildSystemPrompt(tone);

  const overdueDays = daysOverdue(invoice.dueDate);
  const remainingAmount = invoice.amount - invoice.amountPaid;

  const userPrompt = `
Client name: ${client.name}
Invoice: ${invoice.description}
Amount owed: $${remainingAmount.toFixed(2)} (of $${invoice.amount.toFixed(2)} total)
Days overdue: ${overdueDays}
Situation type: ${situationType}
${clientMessage ? `The client just said: "${clientMessage}"\n\nWrite a reply that responds directly to what they said.` : 'Write a payment reminder message.'}
${situationType === 'negotiation' ? `\nYou may agree to a delay of up to ${client.maxDelayDaysOverride ?? freelancer.defaultMaxDelayDays} days or a discount of up to ${client.maxDiscountPctOverride ?? freelancer.defaultMaxDiscountPct}% if it helps close this out. Never offer more than that. Try to get a specific commitment.` : ''}
`.trim();

  return chat({ system: systemPrompt, user: userPrompt, temperature: 0.7, maxTokens: 400 });
}

// ---------- DECISION LOGIC ----------

export async function decideAction(
  client: ClientContext,
  freelancer: FreelancerContext,
  invoice: InvoiceContext,
  situationType: SituationType,
  clientMessage?: string,
  negotiationTerms: NegotiationTerms = {}
): Promise<Decision> {
  // Rule 1: disputes ALWAYS escalate, no matter the trust level. No exceptions.
  // Also escalate if a keyword appears even when the caller forced another situation type.
  const keyword = findEscalationKeyword(clientMessage, freelancer);
  if (keyword) {
    return {
      action: 'ESCALATE',
      reason: `Client message contains the escalation keyword "${keyword}". Requires human review regardless of trust level.`,
    };
  }
  if (situationType === 'dispute') {
    return {
      action: 'ESCALATE',
      reason: 'Situation flagged as a dispute. Requires human review regardless of trust level.',
    };
  }

  // Rule 2: routine reminders
  if (situationType === 'routine') {
    const draftedMessage = await generateAgentMessage(client, freelancer, invoice, situationType, clientMessage);
    return client.autonomyLevel >= 1
      ? { action: 'AUTO_SEND', draftedMessage }
      : { action: 'DRAFT_FOR_APPROVAL', draftedMessage };
  }

  // Rule 3: negotiation. Explicit terms win over terms parsed from the message.
  const terms: NegotiationTerms = { ...extractNegotiationTerms(clientMessage), ...stripUndefined(negotiationTerms) };
  const breach = findBoundaryBreach(client, freelancer, terms);
  if (breach) {
    // The agent never acts beyond the freelancer's boundaries — hand it over.
    return {
      action: 'ESCALATE',
      reason: `Boundary breach: ${breach}. Requires your decision.`,
    };
  }

  const draftedMessage = await generateAgentMessage(client, freelancer, invoice, 'negotiation', clientMessage);
  // Only auto-send if concrete terms are known AND within boundaries (checked above).
  // Without terms we can't verify boundaries, so always draft for approval.
  const hasExplicitTerms = terms.requestedDiscountPct !== undefined || terms.requestedDelayDays !== undefined;

  return client.autonomyLevel === 2 && hasExplicitTerms
    ? { action: 'AUTO_SEND', draftedMessage }
    : { action: 'DRAFT_FOR_APPROVAL', draftedMessage };
}

function stripUndefined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Map a decision to the persisted message status. */
export function decisionStatus(decision: Decision): 'auto_sent' | 'escalated' | 'drafted' {
  return decision.action === 'AUTO_SEND' ? 'auto_sent' : decision.action === 'ESCALATE' ? 'escalated' : 'drafted';
}
