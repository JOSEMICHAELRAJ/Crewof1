/**
 * Demo seed for Collect.
 *
 * Idempotent: every run wipes all tables (children first) and recreates the
 * same story with dates relative to "now", so the demo always looks fresh.
 *
 * Invariant: for every client, 20 (STARTING_TRUST_SCORE) + sum(trustEvents.delta)
 * === client.trustScore, and no running total leaves 0–100. GET /api/clients/:id
 * builds the trust chart from these events, so the series ends at the stored score.
 *
 * Run with: npx prisma db seed
 */
import { PrismaClient, type Prisma, type Client, type Invoice } from "@prisma/client";

const prisma = new PrismaClient();

const STARTING_TRUST_SCORE = 20;
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();

/** A date `days` in the past (negative = future), optionally at a given hour offset. */
function daysAgo(days: number, hours = 0): Date {
  return new Date(NOW - days * DAY - hours * 60 * 60 * 1000);
}
function daysFromNow(days: number): Date {
  return daysAgo(-days);
}
function ref(inv: Invoice): string {
  return "INV-" + inv.id.slice(-6).toUpperCase();
}
function money(n: number): string {
  return "$" + n.toLocaleString("en-US");
}

// Deltas mirror lib/trustConstants.ts (kept local so the seed has no app imports).
const D = {
  APPROVED_UNEDITED: 15,
  APPROVED_EDITED: 5,
  REJECTED: -10,
  POSITIVE_OUTCOME: 10,
} as const;
const REASON = {
  APPROVED_UNEDITED: "Freelancer approved draft unedited",
  APPROVED_EDITED: "Freelancer approved draft after editing it",
  REJECTED: "Freelancer rejected agent draft entirely",
  POSITIVE_OUTCOME: "Client paid after agent follow-up — positive outcome",
} as const;

type Situation = "routine" | "negotiation" | "dispute";

interface MsgInput {
  client: Client;
  invoice: Invoice;
  sender: "agent" | "client" | "freelancer";
  status: string;
  at: Date;
  content: string;
  situationType?: Situation;
  escalationReason?: string;
  resolvedAt?: Date;
  resolutionNote?: string;
}

async function msg(m: MsgInput) {
  return prisma.message.create({
    data: {
      invoiceId: m.invoice.id,
      clientId: m.client.id,
      sender: m.sender,
      status: m.status,
      content: m.content,
      createdAt: m.at,
      situationType: m.situationType ?? "routine",
      escalationReason: m.escalationReason ?? null,
      resolvedAt: m.resolvedAt ?? null,
      resolutionNote: m.resolutionNote ?? null,
    },
  });
}

async function evt(
  client: Client,
  kind: keyof typeof D,
  at: Date,
  messageId?: string
) {
  return prisma.trustEvent.create({
    data: { clientId: client.id, delta: D[kind], reason: REASON[kind], createdAt: at, messageId },
  });
}

async function customEvt(client: Client, delta: number, reason: string, at: Date) {
  return prisma.trustEvent.create({ data: { clientId: client.id, delta, reason, createdAt: at } });
}

/** Agent message + its trust event in one go (event 1 minute after the message). */
async function judged(
  kind: "APPROVED_UNEDITED" | "APPROVED_EDITED" | "REJECTED",
  m: Omit<MsgInput, "sender" | "status">
) {
  const status =
    kind === "APPROVED_UNEDITED" ? "approved_unedited" : kind === "APPROVED_EDITED" ? "approved_edited" : "rejected";
  const message = await msg({ ...m, sender: "agent", status });
  await evt(m.client, kind, new Date(m.at.getTime() + 60_000), message.id);
  return message;
}

async function invoice(
  client: Client,
  data: {
    amount: number;
    description: string;
    due: Date;
    status: string;
    amountPaid?: number;
    paidAt?: Date;
    createdAt?: Date;
  }
) {
  return prisma.invoice.create({
    data: {
      clientId: client.id,
      amount: data.amount,
      amountPaid: data.amountPaid ?? (data.status === "paid" ? data.amount : 0),
      description: data.description,
      dueDate: data.due,
      paidAt: data.paidAt ?? null,
      status: data.status,
      createdAt: data.createdAt ?? new Date(data.due.getTime() - 30 * DAY),
    },
  });
}

/** Snapshot of the evidence packet shape used by lib/trustCourt.ts, as of `asOf`. */
async function evidenceSnapshot(clientId: string, asOf: Date, currentLevel: number) {
  const [events, messages, invoices] = await Promise.all([
    prisma.trustEvent.findMany({ where: { clientId, createdAt: { lte: asOf } }, orderBy: { createdAt: "asc" } }),
    prisma.message.findMany({ where: { clientId, createdAt: { lte: asOf } } }),
    prisma.invoice.findMany({ where: { clientId, createdAt: { lte: asOf } } }),
  ]);
  const currentScore = STARTING_TRUST_SCORE + events.reduce((s, e) => s + e.delta, 0);
  const scoreLevel = currentScore <= 39 ? 0 : currentScore <= 74 ? 1 : 2;
  const messageStats = { approved_unedited: 0, approved_edited: 0, rejected: 0, auto_sent: 0, escalated: 0 };
  for (const m of messages) {
    if (m.status in messageStats) messageStats[m.status as keyof typeof messageStats]++;
  }
  const inv = invoices.map((i) => {
    const paid = i.paidAt && i.paidAt <= asOf ? i.paidAt : null;
    const daysLate = paid ? Math.floor((paid.getTime() - i.dueDate.getTime()) / DAY) : null;
    const daysOverdue =
      !paid && asOf.getTime() > i.dueDate.getTime() ? Math.floor((asOf.getTime() - i.dueDate.getTime()) / DAY) : null;
    return {
      id: i.id,
      amount: i.amount,
      dueDate: i.dueDate.toISOString(),
      paidAt: paid ? paid.toISOString() : null,
      status: paid ? "paid" : daysOverdue !== null ? "overdue" : "sent",
      daysLate,
      daysOverdue,
    };
  });
  const paidInv = inv.filter((i) => i.paidAt !== null);
  return {
    currentScore,
    currentLevel,
    scoreLevel,
    trustEvents: events.map((e) => ({ delta: e.delta, reason: e.reason, createdAt: e.createdAt.toISOString() })),
    messageStats,
    overrideCount: events.filter((e) => e.delta === -25).length,
    invoices: inv,
    paidInvoiceCount: paidInv.length,
    avgDaysLate: paidInv.length ? paidInv.reduce((s, i) => s + (i.daysLate ?? 0), 0) / paidInv.length : 0,
    unpaidOverdueCount: inv.filter((i) => i.daysOverdue !== null).length,
    escalationCount: messageStats.escalated,
  };
}

async function main() {
  console.log("Seeding database...");

  // ── Clean up (children first; FK-safe even without cascades) ───────────────
  await prisma.trustEvent.deleteMany();
  await prisma.trustHearing.deleteMany();
  await prisma.message.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.client.deleteMany();
  await prisma.freelancer.deleteMany();

  // ── Freelancer ──────────────────────────────────────────────────────────────
  const freelancer = await prisma.freelancer.create({
    data: {
      name: "Demo Freelancer",
      email: "demo@collectapp.dev",
      defaultMaxDiscountPct: 15,
      defaultMaxDelayDays: 14,
      escalationKeywords: "refund,lawyer,cancel,chargeback,dispute,legal action,sue",
      defaultTone: "friendly",
    },
  });
  const newClient = (data: Omit<Prisma.ClientUncheckedCreateInput, "freelancerId">) =>
    prisma.client.create({ data: { ...data, freelancerId: freelancer.id } });

  // ════════════════════════════════════════════════════════════════════════════
  // 1. Riya Sharma — Level 2, score 82. Reliable payer, agent auto-sends.
  // ════════════════════════════════════════════════════════════════════════════
  const riya = await newClient({
    name: "Riya Sharma",
    email: "riya@sharmacreative.io",
    company: "Sharma Creative",
    trustScore: 82,
    autonomyLevel: 2,
    toneOverride: "friendly",
    createdAt: daysAgo(110),
  });
  const rAug = await invoice(riya, { amount: 1200, description: "Design retainer — August", due: daysAgo(95), status: "paid", paidAt: daysAgo(94) });
  const rSep = await invoice(riya, { amount: 1200, description: "Design retainer — September", due: daysAgo(65), status: "paid", paidAt: daysAgo(64) });
  const rPack = await invoice(riya, { amount: 1800, description: "Social media asset pack", due: daysAgo(35), status: "paid", paidAt: daysAgo(33) });
  const rBrand = await invoice(riya, { amount: 4200, description: "Brand identity redesign — final deliverables", due: daysAgo(8), status: "overdue" });
  await invoice(riya, { amount: 1200, description: "Design retainer — December", due: daysFromNow(12), status: "sent", createdAt: daysAgo(2) });

  // trust: 20 +17 +15 +10 +5 -10 +15 +10 = 82
  await customEvt(riya, 17, "Initial trust credit — referred client with verified payment history", daysAgo(100));
  await judged("APPROVED_UNEDITED", {
    client: riya, invoice: rAug, at: daysAgo(96),
    content: `Hi Riya! Friendly heads-up that ${ref(rAug)} for the August retainer (${money(1200)}) is due tomorrow. Thanks so much!`,
  });
  await evt(riya, "POSITIVE_OUTCOME", daysAgo(94));
  await judged("APPROVED_EDITED", {
    client: riya, invoice: rSep, at: daysAgo(66),
    content: `Hi Riya — quick reminder that the September retainer (${ref(rSep)}, ${money(1200)}) is due on the 1st. Hope the launch prep is going well!`,
  });
  await judged("REJECTED", {
    client: riya, invoice: rPack, at: daysAgo(50),
    content: `Riya, please note ${ref(rPack)} must be settled by the due date to avoid delays on future work.`,
  });
  await judged("APPROVED_UNEDITED", {
    client: riya, invoice: rPack, at: daysAgo(36),
    content: `Hi Riya! Just a note that ${ref(rPack)} for the social asset pack (${money(1800)}) comes due on Friday. Let me know if you need the files in any other format!`,
  });
  await evt(riya, "POSITIVE_OUTCOME", daysAgo(33));
  // Brand invoice thread — Level 2, so the agent auto-sends routine reminders.
  await msg({
    client: riya, invoice: rBrand, sender: "agent", status: "auto_sent", at: daysAgo(6),
    content: `Hey Riya! Just a quick note — ${ref(rBrand)} for the brand identity project (${money(4200)}) was due a couple of days ago. Whenever you get a chance to process it, that'd be great. Let me know if you have any questions!`,
  });
  await msg({
    client: riya, invoice: rBrand, sender: "agent", status: "auto_sent", at: daysAgo(1, 4),
    content: `Hi Riya, circling back on ${ref(rBrand)} (${money(4200)}). Happy to resend the invoice PDF if it got buried — just say the word.`,
  });
  await msg({
    client: riya, invoice: rBrand, sender: "client", status: "received", at: daysAgo(0, 10),
    content: "So sorry about this! Finance approved it yesterday, it'll go out in Friday's payment run.",
  });
  await msg({
    client: riya, invoice: rBrand, sender: "agent", status: "auto_sent", at: daysAgo(0, 9),
    content: "Perfect, thanks Riya! I'll keep an eye out for it on Friday. Have a great week!",
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 2. Dev Studio Co — Level 1, score 55. Payment-plan negotiation in the inbox.
  // ════════════════════════════════════════════════════════════════════════════
  const dev = await newClient({
    name: "Dev Studio Co",
    email: "billing@devstudio.co",
    company: "Dev Studio Co",
    trustScore: 55,
    autonomyLevel: 1,
    toneOverride: "firm",
    createdAt: daysAgo(100),
  });
  const dP1 = await invoice(dev, { amount: 3000, description: "Phase 1 development", due: daysAgo(80), status: "paid", paidAt: daysAgo(62) });
  const dMaint = await invoice(dev, { amount: 2500, description: "Maintenance retainer — Q3", due: daysAgo(60), status: "paid", paidAt: daysAgo(42) });
  const dP2 = await invoice(dev, { amount: 7800, description: "Full-stack web application — Phase 2 development", due: daysAgo(18), status: "overdue" });
  const dApi = await invoice(dev, { amount: 1800, description: "API integration work", due: daysAgo(10), status: "overdue" });

  // trust: 20 +15 +5 +10 -10 +15 = 55
  await judged("APPROVED_UNEDITED", {
    client: dev, invoice: dP1, at: daysAgo(78),
    content: `Hello, this is a reminder that ${ref(dP1)} for Phase 1 development (${money(3000)}) was due on the ${daysAgo(80).getDate()}th. Please arrange payment at your earliest convenience.`,
  });
  await judged("APPROVED_EDITED", {
    client: dev, invoice: dMaint, at: daysAgo(50),
    content: `Hi team, ${ref(dMaint)} for the Q3 maintenance retainer (${money(2500)}) is now 10 days overdue. Could you confirm when this will be processed?`,
  });
  await evt(dev, "POSITIVE_OUTCOME", daysAgo(42));
  await judged("REJECTED", {
    client: dev, invoice: dP2, at: daysAgo(14),
    content: `${ref(dP2)} is overdue. Work on Phase 3 will be paused until payment of ${money(7800)} is received.`,
  });
  await judged("APPROVED_UNEDITED", {
    client: dev, invoice: dP2, at: daysAgo(12),
    content: `Hello, following up on ${ref(dP2)} for Phase 2 development (${money(7800)}), which is now 6 days past due. Please let me know the expected payment date.`,
  });
  await msg({
    client: dev, invoice: dP2, sender: "client", status: "received", at: daysAgo(2, 3), situationType: "negotiation",
    content: "Hi, we're a bit tight on cash flow right now. Could we do half now ($3,900) and the rest in 30 days? Really appreciate your flexibility.",
  });
  await msg({
    client: dev, invoice: dP2, sender: "agent", status: "drafted", at: daysAgo(2, 2), situationType: "negotiation",
    content:
      "Thanks for reaching out. I can work with a split payment — $3,900 now and the remaining $3,900 within 14 days, by " +
      daysFromNow(12).toLocaleDateString("en-US", { month: "long", day: "numeric" }) +
      ". Thirty days is beyond what I can offer on this invoice. To confirm, could you process the first payment this week? I'll send a revised schedule once it lands.",
  });
  await msg({
    client: dev, invoice: dApi, sender: "agent", status: "drafted", at: daysAgo(0, 6),
    content: `Hello, ${ref(dApi)} for the API integration work (${money(1800)}) is now 10 days overdue. Please confirm a payment date by the end of the week.`,
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 3. Anjali Menon — Level 0, score 20. Brand new; first draft awaiting approval.
  // ════════════════════════════════════════════════════════════════════════════
  const anjali = await newClient({
    name: "Anjali Menon",
    email: "anjali@menondesigns.com",
    trustScore: STARTING_TRUST_SCORE,
    autonomyLevel: 0,
    createdAt: daysAgo(20),
  });
  const aAudit = await invoice(anjali, { amount: 2400, description: "UX audit and wireframes — e-commerce redesign", due: daysAgo(3), status: "overdue", createdAt: daysAgo(18) });
  await invoice(anjali, { amount: 1600, description: "Usability testing sessions (5 participants)", due: daysFromNow(14), status: "sent", createdAt: daysAgo(1) });
  // no trust events yet: 20 + 0 = 20
  await msg({
    client: anjali, invoice: aAudit, sender: "agent", status: "drafted", at: daysAgo(0, 5),
    content: `Hi Anjali! Hope the project is going well. A quick reminder that ${ref(aAudit)} for the UX audit (${money(2400)}) was due a few days ago. No rush — just wanted to make sure it didn't slip through. Let me know if you need anything from me!`,
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 4. Kabir Retail — Level 1, score 60. "refund" message escalated (safety net).
  // ════════════════════════════════════════════════════════════════════════════
  const kabir = await newClient({
    name: "Kabir Retail",
    email: "ops@kabirretail.com",
    company: "Kabir Retail Ltd",
    trustScore: 60,
    autonomyLevel: 1,
    createdAt: daysAgo(90),
  });
  const kFest = await invoice(kabir, { amount: 2000, description: "Festive season social creatives", due: daysAgo(70), status: "paid", paidAt: daysAgo(69) });
  const kCamp = await invoice(kabir, { amount: 5500, description: "Brand campaign creative direction — Q3 launch", due: daysAgo(25), status: "disputed" });

  // trust: 20 +15 +10 +5 +15 -10 +5 = 60
  await judged("APPROVED_UNEDITED", {
    client: kabir, invoice: kFest, at: daysAgo(75),
    content: `Hi Kabir team! ${ref(kFest)} for the festive creatives (${money(2000)}) is due on the ${daysAgo(70).getDate()}th. Thanks in advance!`,
  });
  await evt(kabir, "POSITIVE_OUTCOME", daysAgo(69));
  await judged("APPROVED_EDITED", {
    client: kabir, invoice: kCamp, at: daysAgo(30),
    content: `Hi! A heads-up that ${ref(kCamp)} for the Q3 campaign creative direction (${money(5500)}) is due in 5 days.`,
  });
  await judged("APPROVED_UNEDITED", {
    client: kabir, invoice: kCamp, at: daysAgo(23),
    content: `Hi Kabir team, ${ref(kCamp)} (${money(5500)}) was due two days ago. Could you let me know when it's scheduled?`,
  });
  await judged("REJECTED", {
    client: kabir, invoice: kCamp, at: daysAgo(15),
    content: `Final notice: ${ref(kCamp)} is now 10 days overdue. Late fees will apply.`,
  });
  await judged("APPROVED_EDITED", {
    client: kabir, invoice: kCamp, at: daysAgo(13),
    content: `Hi Kabir team, following up on ${ref(kCamp)} (${money(5500)}), now 12 days overdue. Is anything holding this up on your side?`,
  });
  await msg({
    client: kabir, invoice: kCamp, sender: "client", status: "received", at: daysAgo(1, 2), situationType: "dispute",
    content:
      "We're not happy with the deliverables and we want a refund. The campaign didn't perform as discussed and we feel we were misled about what was included. We may need to consider legal action if this isn't resolved.",
  });
  await msg({
    client: kabir, invoice: kCamp, sender: "agent", status: "escalated", at: daysAgo(1, 1.9), situationType: "dispute",
    escalationReason: 'Client message contains escalation keywords: "refund", "legal action"',
    content:
      "This needs your direct attention — I have not replied. The client is unhappy with the deliverables, is asking for a refund and mentions possible legal action. This is outside what I can handle autonomously; please respond personally.",
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 5. Northwind Labs — score 45 (Level 1 band) but held at Level 0 by Trust Court.
  // ════════════════════════════════════════════════════════════════════════════
  const northwind = await newClient({
    name: "Northwind Labs",
    email: "ops@northwind.example",
    company: "Northwind Labs Inc.",
    trustScore: 45,
    autonomyLevel: 0,
    createdAt: daysAgo(120),
  });
  const nPipe = await invoice(northwind, { amount: 5000, description: "Data pipeline setup", due: daysAgo(90), status: "paid", paidAt: daysAgo(72) });
  const nDash = await invoice(northwind, { amount: 4500, description: "Analytics dashboard", due: daysAgo(60), status: "paid", paidAt: daysAgo(38) });
  const nMl = await invoice(northwind, { amount: 3200, description: "ML model deployment", due: daysAgo(15), status: "overdue" });
  await invoice(northwind, { amount: 1400, description: "Model monitoring add-on", due: daysAgo(5), status: "overdue" });

  // trust: 20 +15 +15 -10 +5 = 45
  await judged("APPROVED_UNEDITED", {
    client: northwind, invoice: nPipe, at: daysAgo(80),
    content: `Hello, ${ref(nPipe)} for the data pipeline setup (${money(5000)}) is now 10 days overdue. Please advise on timing.`,
  });
  await judged("APPROVED_UNEDITED", {
    client: northwind, invoice: nDash, at: daysAgo(50),
    content: `Hello, a reminder that ${ref(nDash)} for the analytics dashboard (${money(4500)}) is 10 days past due.`,
  });
  await judged("REJECTED", {
    client: northwind, invoice: nMl, at: daysAgo(12),
    content: `Northwind, this is the third late invoice in a row. Payment for ${ref(nMl)} is required immediately.`,
  });
  await judged("APPROVED_EDITED", {
    client: northwind, invoice: nMl, at: daysAgo(10),
    content: `Hello, following up on ${ref(nMl)} for the ML deployment (${money(3200)}), now 5 days overdue. Could you share an expected payment date?`,
  });
  await msg({
    client: northwind, invoice: nMl, sender: "client", status: "received", at: daysAgo(6), situationType: "negotiation",
    content: "Our funding round closes at the end of the month — can we settle everything then?",
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 6. Lumen Health — score 80 (Level 2 band) but PINNED to Level 0 (manualOverride).
  //    Regulated healthcare client: every message is reviewed by hand.
  // ════════════════════════════════════════════════════════════════════════════
  const lumen = await newClient({
    name: "Dr. Elena Park",
    email: "accounts@lumenhealth.example",
    company: "Lumen Health",
    trustScore: 80,
    autonomyLevel: 0,
    manualOverride: true,
    toneOverride: "formal",
    maxDiscountPctOverride: 0,
    maxDelayDaysOverride: 7,
    createdAt: daysAgo(70),
  });
  const lAudit = await invoice(lumen, { amount: 6500, description: "Patient portal accessibility audit", due: daysAgo(50), status: "paid", paidAt: daysAgo(49) });
  const lSprint1 = await invoice(lumen, { amount: 3000, description: "WCAG remediation — sprint 1", due: daysAgo(30), status: "paid", paidAt: daysAgo(30) });
  await invoice(lumen, { amount: 4800, description: "WCAG remediation — sprint 2", due: daysFromNow(5), status: "sent", createdAt: daysAgo(10) });
  const lDocs = await invoice(lumen, { amount: 2200, description: "Compliance documentation pack", due: daysAgo(4), status: "overdue" });

  // trust: 20 +15 +5 +10 +5 +10 +15 = 80
  await judged("APPROVED_UNEDITED", {
    client: lumen, invoice: lAudit, at: daysAgo(55),
    content: `Dear Dr. Park, this is a courtesy reminder that ${ref(lAudit)} for the patient portal accessibility audit (${money(6500)}) falls due on ${daysAgo(50).toLocaleDateString("en-US", { month: "long", day: "numeric" })}. Kind regards.`,
  });
  await judged("APPROVED_EDITED", {
    client: lumen, invoice: lAudit, at: daysAgo(51),
    content: `Dear Dr. Park, a brief follow-up: ${ref(lAudit)} is due tomorrow. Please let me know if your accounts team requires a W-9 or PO reference.`,
  });
  await evt(lumen, "POSITIVE_OUTCOME", daysAgo(49));
  await judged("APPROVED_EDITED", {
    client: lumen, invoice: lSprint1, at: daysAgo(32),
    content: `Dear Dr. Park, ${ref(lSprint1)} for WCAG remediation sprint 1 (${money(3000)}) is due in two days. Thank you.`,
  });
  await evt(lumen, "POSITIVE_OUTCOME", daysAgo(30));
  await judged("APPROVED_UNEDITED", {
    client: lumen, invoice: lDocs, at: daysAgo(3),
    content: `Dear Dr. Park, ${ref(lDocs)} for the compliance documentation pack (${money(2200)}) was due on ${daysAgo(4).toLocaleDateString("en-US", { month: "long", day: "numeric" })}. We would be grateful if it could be processed this week.`,
  });
  await msg({
    client: lumen, invoice: lDocs, sender: "client", status: "received", at: daysAgo(1, 5), situationType: "negotiation",
    content: "Our AP cycle runs on the 15th of next month. Could this invoice be included in that run?",
  });
  await msg({
    client: lumen, invoice: lDocs, sender: "agent", status: "drafted", at: daysAgo(1, 4), situationType: "negotiation",
    content: `Dear Dr. Park, thank you for letting us know. Unfortunately we are only able to extend payment terms by up to 7 days, so we would ask that ${ref(lDocs)} be settled by ${daysFromNow(3).toLocaleDateString("en-US", { month: "long", day: "numeric" })}. Please let us know if an off-cycle payment is possible. Kind regards.`,
  });

  // ════════════════════════════════════════════════════════════════════════════
  // 7. Pixel & Pine Studio — Level 2, score 85. Auto-sent reminders + a resolved escalation.
  // ════════════════════════════════════════════════════════════════════════════
  const pine = await newClient({
    name: "Maya Lin",
    email: "maya@pixelandpine.studio",
    company: "Pixel & Pine Studio",
    trustScore: 85,
    autonomyLevel: 2,
    toneOverride: "friendly",
    createdAt: daysAgo(140),
  });
  const pIcons = await invoice(pine, { amount: 900, description: "Icon set — 40 glyphs", due: daysAgo(120), status: "paid", paidAt: daysAgo(121) });
  const pIllus = await invoice(pine, { amount: 2200, description: "Website illustrations", due: daysAgo(80), status: "paid", paidAt: daysAgo(80) });
  const pOct = await invoice(pine, { amount: 1500, description: "Monthly retainer — October", due: daysAgo(34), status: "paid", paidAt: daysAgo(33) });
  const pNov = await invoice(pine, { amount: 1500, description: "Monthly retainer — November", due: daysAgo(4), status: "paid", paidAt: daysAgo(2) });
  await invoice(pine, { amount: 1500, description: "Monthly retainer — December", due: daysFromNow(27), status: "sent", createdAt: daysAgo(1) });

  // trust: 20 +15 +10 +5 -10 +10 +15 +10 +10 = 85
  await judged("APPROVED_UNEDITED", {
    client: pine, invoice: pIcons, at: daysAgo(125),
    content: `Hi Maya! The icon set invoice (${ref(pIcons)}, ${money(900)}) is due next week — thanks again for a fun project!`,
  });
  await evt(pine, "POSITIVE_OUTCOME", daysAgo(121));
  await judged("APPROVED_EDITED", {
    client: pine, invoice: pIllus, at: daysAgo(85),
    content: `Hi Maya, a gentle reminder that ${ref(pIllus)} for the website illustrations (${money(2200)}) is due on the ${daysAgo(80).getDate()}th.`,
  });
  await judged("REJECTED", {
    client: pine, invoice: pIllus, at: daysAgo(82),
    content: `Maya, ${ref(pIllus)} is due soon. Please pay on time.`,
  });
  await evt(pine, "POSITIVE_OUTCOME", daysAgo(80));
  await judged("APPROVED_UNEDITED", {
    client: pine, invoice: pOct, at: daysAgo(37),
    content: `Hi Maya! October's retainer (${ref(pOct)}, ${money(1500)}) is due on the ${daysAgo(34).getDate()}th. Have a lovely week!`,
  });
  await evt(pine, "POSITIVE_OUTCOME", daysAgo(33));
  // Escalation that the freelancer has since resolved.
  await msg({
    client: pine, invoice: pNov, sender: "client", status: "received", at: daysAgo(20), situationType: "dispute",
    content: "Heads up — budgets are being cut and we might need to cancel the retainer from January. Will confirm soon.",
  });
  await msg({
    client: pine, invoice: pNov, sender: "agent", status: "resolved", at: daysAgo(20, -0.1), situationType: "dispute",
    escalationReason: 'Client message contains escalation keyword: "cancel"',
    resolvedAt: daysAgo(18),
    resolutionNote: "Called Maya — budget confirmed through Q1, retainer continues. No reply needed from the agent.",
    content:
      "Escalating instead of replying: the client mentions possibly cancelling the retainer. Contract changes are outside my boundaries — please follow up personally.",
  });
  await msg({
    client: pine, invoice: pNov, sender: "agent", status: "auto_sent", at: daysAgo(5),
    content: `Hi Maya! Quick reminder that November's retainer (${ref(pNov)}, ${money(1500)}) is due on ${daysAgo(4).toLocaleDateString("en-US", { weekday: "long" })}. Thanks!`,
  });
  await msg({
    client: pine, invoice: pNov, sender: "client", status: "received", at: daysAgo(2, 2),
    content: "Paid this morning — thanks for the nudge!",
  });
  await evt(pine, "POSITIVE_OUTCOME", daysAgo(2));

  // ════════════════════════════════════════════════════════════════════════════
  // 8. Hollis & Grant — Level 0, score 15. Slow payer; partial payment + draft invoice.
  // ════════════════════════════════════════════════════════════════════════════
  const hollis = await newClient({
    name: "Tom Hollis",
    email: "tom@hollisgrant.example",
    company: "Hollis & Grant Architects",
    trustScore: 15,
    autonomyLevel: 0,
    toneOverride: "firm",
    createdAt: daysAgo(130),
  });
  const hCards = await invoice(hollis, { amount: 950, description: "Business card redesign", due: daysAgo(100), status: "paid", paidAt: daysAgo(75) });
  const hSign = await invoice(hollis, { amount: 3600, amountPaid: 1200, description: "Office signage & wayfinding design", due: daysAgo(21), status: "partial" });
  await invoice(hollis, { amount: 2800, description: "Annual report layout", due: daysFromNow(30), status: "draft", createdAt: daysAgo(0, 8) });

  // trust: 20 +5 -10 +5 -10 +5 = 15
  await judged("APPROVED_EDITED", {
    client: hollis, invoice: hCards, at: daysAgo(98),
    content: `Hello Tom, ${ref(hCards)} for the business card redesign (${money(950)}) is now 2 days overdue. Please arrange payment.`,
  });
  await judged("REJECTED", {
    client: hollis, invoice: hCards, at: daysAgo(90),
    content: `Hi Tom!! Just checking in on that little invoice whenever you have a sec :)`,
  });
  await judged("APPROVED_EDITED", {
    client: hollis, invoice: hCards, at: daysAgo(85),
    content: `Hello Tom, ${ref(hCards)} (${money(950)}) is now 15 days overdue. Please confirm a payment date this week.`,
  });
  await judged("REJECTED", {
    client: hollis, invoice: hSign, at: daysAgo(19),
    content: `Tom, ${ref(hSign)} is overdue. I will stop all work until it is paid in full.`,
  });
  await judged("APPROVED_EDITED", {
    client: hollis, invoice: hSign, at: daysAgo(17),
    content: `Hello Tom, ${ref(hSign)} for the signage and wayfinding design (${money(3600)}) is 4 days overdue. Please confirm when payment will be made.`,
  });
  await msg({
    client: hollis, invoice: hSign, sender: "client", status: "received", at: daysAgo(9), situationType: "negotiation",
    content: "Sent $1,200 today. The rest once the board signs off on the final signage, probably mid next month.",
  });

  // ════════════════════════════════════════════════════════════════════════════
  // Trust Court hearings
  // ════════════════════════════════════════════════════════════════════════════
  const riyaHearingAt = daysAgo(32);
  await prisma.trustHearing.create({
    data: {
      clientId: riya.id,
      triggerReason: "Trust score crossed 75 (now 82) — promotion to Level 2 requested",
      evidenceJson: JSON.stringify(await evidenceSnapshot(riya.id, riyaHearingAt, 1), null, 2),
      prosecution:
        "The client's score was knocked back by a rejected draft only 18 days before this hearing, showing the agent's tone for this client is not yet reliable. The positive record covers three invoices, all of them small retainers or asset packs under $2,000. A $4,200 brand identity invoice is coming due, and the client has never been tested at that amount. Full autonomy would let the agent send reminders on it with no review. Residual risk is low but not zero.",
      defense:
        "The client has paid every invoice on record, two within a day of the due date and one two days after. Three of the four agent drafts were approved, two of them with no edits. The single rejection was about the agent's tone, not the client's behaviour, and the next draft was approved unedited. There are no escalations, no overrides and no unpaid overdue invoices. The evidence shows a reliable payer and a well-calibrated agent.",
      verdict: "PROMOTE",
      reasoning:
        "The client meets every Level 2 requirement: score 82, at least three approved messages, multiple paid invoices with an average of under two days late, and no unpaid overdue invoices. The prosecution's concern about invoice size is speculative and not supported by any adverse evidence.",
      conditions: "Re-review automatically if any reminder is overridden or an invoice goes more than 14 days overdue.",
      fromLevel: 1,
      toLevel: 2,
      createdAt: riyaHearingAt,
    },
  });

  const northwindHearingAt = daysAgo(9);
  await prisma.trustHearing.create({
    data: {
      clientId: northwind.id,
      triggerReason: "Trust score crossed 40 (now 45) — promotion to Level 1 requested",
      evidenceJson: JSON.stringify(await evidenceSnapshot(northwind.id, northwindHearingAt, 0), null, 2),
      prosecution:
        "Both paid invoices were settled late, by 18 and 22 days, an average of 20 days. The ML deployment invoice is currently unpaid and overdue. The freelancer recently rejected a draft for this client outright, a sign that conversations with Northwind are delicate. Granting soft autonomy now would let the agent send follow-ups to a client whose payment pattern is getting worse, not better.",
      defense:
        "The freelancer has approved three of the four agent drafts for this client, two without edits. The client has paid every invoice that has run its course, $9,500 in total, and has never triggered an escalation. The score has legitimately reached the Level 1 band through approvals, not adjustments.",
      verdict: "HOLD",
      reasoning:
        "Approval behaviour supports Level 1, but the average payment delay of 20 days is above the 14-day ceiling for promotion, and there is an open overdue invoice. Autonomy stays at Level 0 until the payment pattern improves.",
      conditions: "Reconsider once the ML deployment invoice is paid and the next invoice is settled within 14 days of its due date.",
      fromLevel: 0,
      toLevel: 0,
      createdAt: northwindHearingAt,
    },
  });

  // ── Self-check: trust invariant ─────────────────────────────────────────────
  const clients = await prisma.client.findMany({ include: { trustEvents: { orderBy: { createdAt: "asc" } } } });
  for (const c of clients) {
    let running = STARTING_TRUST_SCORE;
    for (const e of c.trustEvents) {
      running += e.delta;
      if (running < 0 || running > 100) throw new Error(`${c.name}: running score left 0–100 (${running})`);
    }
    if (running !== c.trustScore) {
      throw new Error(`${c.name}: events sum to ${running} but trustScore is ${c.trustScore}`);
    }
    const lvl = `L${c.autonomyLevel}${c.manualOverride ? " (pinned)" : ""}`;
    console.log(`  ✓ ${c.name.padEnd(16)} score ${String(c.trustScore).padStart(3)}  ${lvl}  (${c.trustEvents.length} events)`);
  }

  console.log("\nSeed complete. Run 'npm run dev' to start the app.");
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
