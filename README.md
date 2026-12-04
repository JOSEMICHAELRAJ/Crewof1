# Collect

An AI agent that has awkward payment conversations on behalf of freelancers, so they don't have to.

## What it does

Collect drafts — and, once trusted, autonomously sends — payment reminders, negotiates delays and partial payments, and handles disputes. Trust is tracked **per client relationship** via a Trust Ladder, so the agent earns autonomy gradually and never acts beyond the boundaries you set.

## Setup

### Prerequisites
- Node 20.x LTS
- A Groq API key (get one at https://console.groq.com). The agent and Trust Court call `openai/gpt-oss-120b` through Groq's OpenAI-compatible API.

### Install

```bash
npm install
```

### Environment

Copy `.env.example` to `.env` and fill in your API key:

```
GROQ_API_KEY=your_key_here
DATABASE_URL="file:./dev.db"
```

### Database

SQLite via Prisma (`prisma/schema.prisma`, database file `prisma/dev.db`).

```bash
npx prisma migrate dev   # apply all migrations (creates prisma/dev.db) and generate the client
npx prisma db seed       # load demo data (safe to re-run: wipes and recreates everything)
```

Shortcuts: `npm run db:migrate`, `npm run db:seed`, `npm run db:generate`, `npm run db:studio`, and `npm run db:reset` (drop, re-migrate and re-seed).

Models: `Freelancer` → `Client` → `Invoice` → `Message`, plus `TrustEvent` (one row per score change) and `TrustHearing` (Trust Court records). Deleting a client cascades to its invoices, messages, trust events and hearings; deleting an invoice cascades to its messages. String "enum" columns:

- `Invoice.status`: `draft` · `sent` · `overdue` · `partial` · `disputed` · `paid`
- `Message.status`: `drafted` · `approved_unedited` · `approved_edited` · `rejected` · `auto_sent` · `escalated` · `resolved` · `received` (inbound client message)
- `Message.situationType`: `routine` · `negotiation` · `dispute`; escalated messages also store `escalationReason`, and resolved ones `resolvedAt` + `resolutionNote`

### Run

```bash
npm run dev
```

App runs at http://localhost:3000

## The Trust Ladder

Trust is tracked per client, not globally. Three levels:

| Level | Score | Behavior |
|-------|-------|----------|
| 0 — Observe only | 0–39 | Every message drafted, nothing sends without your approval |
| 1 — Soft autonomy | 40–74 | Routine reminders auto-send; negotiations still need approval |
| 2 — Full autonomy | 75–100 | Agent handles negotiation within your set boundaries; anything outside boundaries escalates to you |

> **The score proposes, the Trust Court decides.** When a score crosses a level threshold, a Trust Court hearing is convened automatically and its verdict (`PROMOTE` / `HOLD` / `DEMOTE`) sets the level. A client can therefore sit above 40 and still be held at Level 0 if their payment history doesn't back it up. Levels you pin manually are never changed by a hearing.

**Trust score deltas:**
- Approve unedited: +15
- Approve after editing: +5
- Reject: −10
- Override/undo an auto-send: −25
- Client pays on time after agent interaction: +10

**Escalation is always immediate** — if a client message contains any escalation keyword (refund, lawyer, cancel, chargeback, dispute, etc.), the agent stops and flags it for you regardless of trust level. This is the core safety net. The same happens when a client asks for a discount or delay beyond your boundaries.

## API Reference

All routes return JSON. Errors are always `{ "error": string }` with a meaningful status: `400` invalid body / invalid JSON / out-of-range value, `404` unknown id, `409` wrong state (e.g. approving a message that isn't `drafted`), `502` LLM upstream failure, `503` LLM not configured (`GROQ_API_KEY` missing or rejected), `500` anything else.

| Method | Route | Body / query | Response |
|--------|-------|--------------|----------|
| GET | `/api/summary` | — | `{ outstanding, overdueAmount, overdueCount, draftedCount, escalatedCount, autoSentThisWeek, clientCount }` (amounts exclude `paid`/`draft` invoices and subtract `amountPaid`; "this week" = last 7 days) |
| GET | `/api/clients` | — | Clients with trust score, level, `outstanding`, `pendingDrafts` |
| POST | `/api/clients` | `{ name, email, company? }` | Created client (`201`) |
| GET | `/api/clients/:id` | — | Client with invoices, messages, trust events, `trustSeries` (each event with `scoreAfter`; the last point equals the stored `trustScore`) and `trustSeriesStart` |
| PATCH | `/api/clients/:id` | any of `{ maxDiscountPctOverride: 0–100 \| null, maxDelayDaysOverride: 0–365 \| null, toneOverride: "friendly"\|"firm"\|"formal" \| null, autonomyLevel: 0–2, manualOverride: boolean }` (`null` clears an override) | Updated client |
| POST | `/api/clients/:id/trust-hearing` | — | Convenes a Trust Court hearing; returns the hearing |
| GET | `/api/clients/:id/trust-hearings` | — | Hearings, newest first |
| GET | `/api/invoices` | `?clientId=` | Invoices |
| POST | `/api/invoices` | `{ clientId, amount > 0, description, dueDate (ISO), status? }` | Created invoice (`201`) |
| POST | `/api/invoices/:id/mark-paid` | — | `{ invoice, trust }`. Sets `status: "paid"`, `amountPaid = amount`, `paidAt`. If the agent messaged about this invoice, applies the +10 positive-outcome delta (`trust` is the trust result, possibly with `hearing`; otherwise `null`). `409` if already paid |
| GET | `/api/messages` | `?status=` (`drafted`, `escalated`, `resolved`, ...), `?clientId=` | Messages with client, invoice, `daysOverdue`, `situationType`, `escalationReason` |
| POST | `/api/messages/:id/approve` | `{ editedContent? }` | `{ message, newScore, newLevel, previousLevel, leveledUp, leveledDown, hearingNeeded, hearing?, hearingError? }`. `409` unless status is `drafted` |
| POST | `/api/messages/:id/reject` | — | `{ message, newScore, newLevel, previousLevel, leveledUp, leveledDown, hearingNeeded }`. `409` unless status is `drafted` |
| POST | `/api/messages/:id/resolve` | `{ note? }` | The updated message (`status: "resolved"`, `resolvedAt`, `resolutionNote`). No trust change. `409` unless status is `escalated` |
| POST | `/api/agent/draft` | `{ clientId, invoiceId, situationType?, clientMessage?, requestedDiscountPct?: 0–100, requestedDelayDays?: 0–365 }` | `{ message, decision, situationType }` |
| POST | `/api/simulate-reply` | `{ clientId, invoiceId, content, requestedDiscountPct?, requestedDelayDays? }` | `{ clientMessage, agentMessage, decision, situationType }` |
| GET | `/api/settings` | — | Freelancer defaults |
| PATCH | `/api/settings` | any of `{ name, email, defaultMaxDiscountPct: 0–100, defaultMaxDelayDays: 0–365, defaultTone, escalationKeywords: "a,b" \| string[] }` | Updated settings |

Agent messages store `situationType` (`routine` / `negotiation` / `dispute`) and, when escalated, an `escalationReason` naming the matched keyword or the breached boundary (e.g. "Requested discount of 25% exceeds the 15% maximum"). If a hearing is due but the LLM is unavailable, the approval or payment still goes through and the response carries `hearingError`.

## Demo seed data

`npx prisma db seed` creates one freelancer and 8 demo clients. All dates are relative to the time you seed, and each client's trust events add up from the starting score of 20 to its stored score, so the trust chart always ends at the score shown.

1. **Riya Sharma** — Level 2 (score 82). Reliable payer; the agent auto-sent routine reminders this week and she replied. Trust Court hearing: PROMOTE 1 → 2.
2. **Dev Studio Co** — Level 1 (score 55). Asked to pay half now and half in 30 days; the negotiation reply (capped at the 14-day boundary) is drafted and awaiting approval, plus a second drafted reminder.
3. **Anjali Menon** — Level 0 (score 20). New client, first reminder draft waiting for approval.
4. **Kabir Retail** — Level 1 (score 60). Client message containing "refund" + escalated agent response — proves the safety net works at any trust level. Invoice is `disputed`.
5. **Northwind Labs** — score 45 (Level 1 band) but still Level 0: Trust Court HOLD because payments average 20 days late.
6. **Lumen Health (Dr. Elena Park)** — score 80 but **pinned** to Level 0 (`manualOverride`), formal tone, 0% discount / 7-day delay limits. Delay request with a drafted counter-offer.
7. **Pixel & Pine Studio (Maya Lin)** — Level 2 (score 85). Auto-sent reminder that got paid, and a "cancel" escalation the freelancer has already **resolved**.
8. **Hollis & Grant (Tom Hollis)** — Level 0 (score 15). Slow payer with a `partial` invoice and a `draft` invoice.

Totals: 29 invoices covering every status, 48 messages (4 drafted, 1 escalated, 1 resolved, 4 auto-sent in the last 7 days), 41 trust events and 2 Trust Court hearings.

## Tech stack

- Next.js 16 (App Router), TypeScript, Tailwind CSS
- Prisma ORM + SQLite (swappable to Postgres — change `provider` in `schema.prisma`)
- Groq (`openai/gpt-oss-120b` via the `openai` SDK) for message drafting and Trust Court hearings

## License

MIT
