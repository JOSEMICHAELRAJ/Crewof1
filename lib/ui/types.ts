// Shapes returned by the app's API routes, as consumed by the UI.
import type { InvoiceStatus, MessageStatus as BaseMessageStatus, MessageSender, TonePreference } from "@/lib/types";

export type MessageStatus = BaseMessageStatus | "resolved";
export type SituationType = "routine" | "negotiation" | "dispute";

export interface Summary {
  outstanding: number;
  overdueAmount: number;
  overdueCount: number;
  draftedCount: number;
  escalatedCount: number;
  autoSentThisWeek: number;
  clientCount: number;
}

export interface ClientSummary {
  id: string;
  name: string;
  email: string;
  company: string | null;
  trustScore: number;
  autonomyLevel: number;
  manualOverride: boolean;
  outstanding: number;
  pendingDrafts: number;
  lastInvoiceStatus: InvoiceStatus | null;
  lastInvoiceDueDate: string | null;
  createdAt: string;
}

export interface InvoiceRow {
  id: string;
  clientId?: string;
  amount: number;
  amountPaid: number;
  description: string;
  status: InvoiceStatus;
  dueDate: string;
  createdAt?: string;
}

export interface InboxMessage {
  id: string;
  clientId: string;
  content: string;
  status: MessageStatus;
  sender: MessageSender;
  createdAt: string;
  daysOverdue: number;
  situationType?: SituationType | null;
  escalationReason?: string | null;
  client: { id: string; name: string; trustScore: number; autonomyLevel: number };
  invoice: InvoiceRow;
}

export interface ThreadMessage {
  id: string;
  sender: MessageSender;
  content: string;
  status: MessageStatus;
  createdAt: string;
  situationType?: SituationType | null;
  escalationReason?: string | null;
  invoice: { id: string; amount: number; description: string; status: InvoiceStatus };
}

export interface TrustEventRow {
  id: string;
  delta: number;
  reason: string;
  createdAt: string;
  scoreAfter: number;
}

export interface TrustHearing {
  id: string;
  triggerReason: string;
  prosecution: string;
  defense: string;
  verdict: "PROMOTE" | "HOLD" | "DEMOTE" | string;
  reasoning: string;
  conditions: string | null;
  fromLevel: number;
  toLevel: number;
  createdAt: string;
}

export interface ClientDetail {
  id: string;
  name: string;
  email: string;
  company: string | null;
  trustScore: number;
  autonomyLevel: number;
  manualOverride: boolean;
  maxDiscountPctOverride: number | null;
  maxDelayDaysOverride: number | null;
  toneOverride: TonePreference | null;
  freelancer: {
    defaultMaxDiscountPct: number;
    defaultMaxDelayDays: number;
    defaultTone: TonePreference;
    escalationKeywords: string;
  };
  invoices: InvoiceRow[];
  messages: ThreadMessage[];
  trustEvents: Omit<TrustEventRow, "scoreAfter">[];
  trustSeries: TrustEventRow[];
  /** Score before the first recorded event (newer API); falls back to the starting score. */
  trustSeriesStart?: number;
}

export interface Settings {
  id: string;
  name: string;
  email: string;
  defaultMaxDiscountPct: number;
  defaultMaxDelayDays: number;
  escalationKeywords: string;
  defaultTone: TonePreference;
}

export interface ApproveResult {
  newScore: number;
  newLevel: number;
  previousLevel: number;
  leveledUp: boolean;
  leveledDown: boolean;
  hearing?: TrustHearing;
  hearingError?: string;
}

export interface SimResult {
  clientMessage: { content: string };
  agentMessage: { content: string; status: MessageStatus };
  situationType: "routine" | "negotiation" | "dispute" | string;
  decision: { action: "AUTO_SEND" | "DRAFT_FOR_APPROVAL" | "ESCALATE"; draftedMessage?: string; reason?: string };
}
