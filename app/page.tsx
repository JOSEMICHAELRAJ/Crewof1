"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useApi } from "@/lib/ui/api";
import { cx, daysSince, greeting, money, moneyCompact, plural } from "@/lib/ui/format";
import { LEVELS, TRUST_DELTAS } from "@/lib/ui/levels";
import type { ClientSummary, InboxMessage, Summary } from "@/lib/ui/types";
import { Icon, type IconName } from "@/components/ui/Icon";
import {
  Avatar, ButtonLink, Card, CardHeader, CountPill, EmptyState, ErrorState, Eyebrow, Input, Page, Segmented, Select, Skeleton,
} from "@/components/ui/primitives";
import { InvoiceStatusBadge, LevelBadge, NextLevelHint, TrustMeter } from "@/components/domain/trust";

type Filter = "all" | "attention" | "0" | "1" | "2";
type Sort = "attention" | "outstanding" | "trust" | "name";

const needsAttention = (c: ClientSummary) =>
  c.pendingDrafts > 0 || c.lastInvoiceStatus === "overdue" || c.lastInvoiceStatus === "disputed";

const attentionRank = (c: ClientSummary) =>
  (c.lastInvoiceStatus === "disputed" ? 4 : 0) + (c.pendingDrafts > 0 ? 2 : 0) + (c.lastInvoiceStatus === "overdue" ? 1 : 0);

export default function Dashboard() {
  const clients = useApi<ClientSummary[]>("/api/clients");
  const summary = useApi<Summary>("/api/summary");
  const escalated = useApi<InboxMessage[]>("/api/messages?status=escalated");
  const drafted = useApi<InboxMessage[]>("/api/messages?status=drafted");

  const list = clients.data ?? [];
  const s = summary.data;
  const kpi = {
    outstanding: s?.outstanding ?? list.reduce((a, c) => a + c.outstanding, 0),
    overdueCount: s?.overdueCount ?? list.filter((c) => c.lastInvoiceStatus === "overdue").length,
    overdueAmount: s?.overdueAmount ?? null,
    drafted: s?.draftedCount ?? drafted.data?.length ?? list.reduce((a, c) => a + c.pendingDrafts, 0),
    escalated: s?.escalatedCount ?? escalated.data?.length ?? 0,
    autoSent: s?.autoSentThisWeek ?? null,
  };
  const attentionTotal = kpi.drafted + kpi.escalated;
  const loading = clients.loading && !clients.data;

  return (
    <Page>
      <header className="mb-8 animate-fade-up">
        <Eyebrow className="mb-2">
          {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
        </Eyebrow>
        <h1 className="font-display text-[38px] sm:text-[46px] leading-[1.02] tracking-[-0.01em] text-ink">
          {greeting()}.{" "}
          {loading ? null : attentionTotal > 0 ? (
            <span className="text-ink-3">
              <Link href="/inbox" className="italic text-accent hover:underline decoration-2 underline-offset-4">
                {plural(attentionTotal, "thing")}
              </Link>{" "}
              need{attentionTotal === 1 ? "s" : ""} you.
            </span>
          ) : (
            <span className="text-ink-3">You&rsquo;re <span className="italic text-accent">all caught up.</span></span>
          )}
        </h1>
        <p className="text-[15px] text-ink-2 mt-3 max-w-2xl">
          Collect is handling {plural(list.length, "client relationship")}. It drafts, negotiates within your limits, and hands you anything sensitive.
        </p>
      </header>

      {/* KPI tiles */}
      <section aria-label="Key figures" className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
        <Kpi loading={loading} icon="dollar" label="Outstanding" value={moneyCompact(kpi.outstanding)}
          sub={`across ${plural(list.filter((c) => c.outstanding > 0).length, "client")}`} />
        <Kpi loading={loading} icon="clock" label="Overdue" tone={kpi.overdueCount ? "danger" : undefined}
          value={kpi.overdueAmount != null ? moneyCompact(kpi.overdueAmount) : String(kpi.overdueCount)}
          sub={kpi.overdueAmount != null ? plural(kpi.overdueCount, "invoice") : `client${kpi.overdueCount === 1 ? "" : "s"} with overdue invoices`} />
        <Kpi loading={loading} icon="inbox" label="Awaiting review" href="/inbox" tone={kpi.escalated ? "danger" : kpi.drafted ? "warn" : undefined}
          value={String(attentionTotal)}
          sub={kpi.escalated ? `${kpi.escalated} escalated · ${kpi.drafted} drafts` : `${plural(kpi.drafted, "draft")} to approve`} />
        {kpi.autoSent != null ? (
          <Kpi loading={loading} icon="bolt" label="Handled by agent" value={String(kpi.autoSent)} sub="messages auto-sent this week" />
        ) : (
          <Kpi loading={loading} icon="ladder" label="Full autonomy" value={String(list.filter((c) => c.autonomyLevel === 2).length)}
            sub={`of ${plural(list.length, "client")} at ${LEVELS[2].short}`} />
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-10">
        <AttentionQueue className="lg:col-span-2" escalated={escalated.data ?? []} drafted={drafted.data ?? []}
          loading={(escalated.loading && !escalated.data) || (drafted.loading && !drafted.data)} />
        <LadderExplainer />
      </div>

      <ClientList clients={list} loading={loading} error={clients.error} onRetry={clients.reload} />
    </Page>
  );
}

/* ── KPI tile ───────────────────────────────────────────────────────────── */

function Kpi({ icon, label, value, sub, tone, href, loading }: {
  icon: IconName; label: string; value: string; sub: string; tone?: "danger" | "warn"; href?: string; loading?: boolean;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-ink-3 font-medium">{label}</p>
        <span className={cx("grid place-items-center size-7 rounded-lg",
          tone === "danger" ? "bg-danger-soft text-danger" : tone === "warn" ? "bg-warn-soft text-warn" : "bg-sunken text-ink-3")}>
          <Icon name={icon} size={15} />
        </span>
      </div>
      {loading ? <Skeleton className="h-9 w-24 mt-3" /> : (
        <p className="mt-2 text-[30px] font-semibold tracking-tight text-ink tabular leading-none pt-1">{value}</p>
      )}
      <p className="text-xs text-ink-3 mt-2 truncate">{sub}</p>
    </>
  );
  const cls = "block min-w-0 rounded-2xl bg-surface border border-line shadow-sm p-4 sm:p-5 animate-fade-up";
  return href ? (
    <Link href={href} className={cx(cls, "transition-shadow hover:shadow-md hover:border-line-strong")}>{body}</Link>
  ) : <div className={cls}>{body}</div>;
}

/* ── Needs-your-attention queue ─────────────────────────────────────────── */

function AttentionQueue({ escalated, drafted, loading, className }: {
  escalated: InboxMessage[]; drafted: InboxMessage[]; loading: boolean; className?: string;
}) {
  const items = [...escalated.map((m) => ({ m, kind: "escalated" as const })), ...drafted.map((m) => ({ m, kind: "draft" as const }))];
  const shown = items.slice(0, 4);
  return (
    <Card className={className}>
      <CardHeader icon="inbox" title="Needs your attention"
        subtitle={items.length ? "Escalations first, then drafts waiting on approval" : undefined}
        action={items.length > 0 && <ButtonLink href="/inbox" variant="ghost" size="sm" iconRight="arrow-right">Open inbox</ButtonLink>} />
      {loading ? (
        <div className="px-5 pb-5 flex flex-col gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : shown.length === 0 ? (
        <EmptyState icon="check-circle" title="Inbox zero" body="Nothing is waiting on you. Collect will draft messages as invoices come due." className="py-10" />
      ) : (
        <ul className="px-2 pb-2">
          {shown.map(({ m, kind }) => (
            <li key={m.id}>
              <Link href={`/inbox?m=${m.id}`}
                className="group flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-subtle transition-colors">
                <span className="relative">
                  <Avatar name={m.client.name} size={36} />
                  <span className={cx("absolute -bottom-0.5 -right-0.5 grid place-items-center size-4 rounded-full ring-2 ring-surface",
                    kind === "escalated" ? "bg-danger text-white" : "bg-warn text-white")}>
                    <Icon name={kind === "escalated" ? "alert" : "edit"} size={9} />
                  </span>
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-ink truncate">{m.client.name}</p>
                    <span className={cx("text-[11px] font-semibold uppercase tracking-wider", kind === "escalated" ? "text-danger" : "text-warn")}>
                      {kind === "escalated" ? "Escalated" : "Draft"}
                    </span>
                  </div>
                  <p className="text-[13px] text-ink-3 truncate">{m.content}</p>
                </div>
                <div className="hidden sm:block text-right shrink-0">
                  <p className="text-sm font-medium text-ink tabular">{money(m.invoice.amount - (m.invoice.amountPaid ?? 0))}</p>
                  <p className="text-xs text-ink-3">{m.daysOverdue > 0 ? `${m.daysOverdue}d overdue` : "not yet due"}</p>
                </div>
                <Icon name="chevron-right" size={16} className="text-ink-3 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            </li>
          ))}
          {items.length > shown.length && (
            <li className="px-3 pt-1 pb-2 text-xs text-ink-3">+ {items.length - shown.length} more in the inbox</li>
          )}
        </ul>
      )}
    </Card>
  );
}

/* ── How trust works ────────────────────────────────────────────────────── */

function LadderExplainer() {
  const deltas = [
    { label: "Approve unedited", v: TRUST_DELTAS.APPROVED_UNEDITED },
    { label: "Approve with edits", v: TRUST_DELTAS.APPROVED_EDITED },
    { label: "Client pays on time", v: TRUST_DELTAS.POSITIVE_OUTCOME },
    { label: "Reject a draft", v: TRUST_DELTAS.REJECTED },
  ];
  return (
    <Card className="relative overflow-hidden">
      <div aria-hidden="true" className="absolute -right-10 -top-10 size-40 rounded-full bg-accent-soft blur-2xl opacity-80" />
      <CardHeader icon="ladder" title="The trust ladder" subtitle="Autonomy is earned per client, never globally." className="relative" />
      <div className="relative px-5 pb-5">
        <ol className="flex flex-col gap-1.5 mb-4">
          {[...LEVELS].reverse().map((l) => (
            <li key={l.level} className="flex items-center gap-2.5 text-[13px]">
              <span className={cx("grid place-items-center h-5 w-7 rounded-md text-[10.5px] font-bold text-white", l.bar)}>{l.short}</span>
              <span className="font-medium text-ink">{l.label}</span>
              <span className="ml-auto text-xs text-ink-3 tabular">{l.min}–{l.max}</span>
            </li>
          ))}
        </ol>
        <div className="rounded-xl bg-subtle border border-line p-3">
          {deltas.map((d) => (
            <div key={d.label} className="flex items-center justify-between text-xs py-1">
              <span className="text-ink-2">{d.label}</span>
              <span className={cx("font-semibold tabular inline-flex items-center gap-1", d.v > 0 ? "text-good" : "text-danger")}>
                <Icon name={d.v > 0 ? "trending" : "alert"} size={11} />{d.v > 0 ? "+" : "−"}{Math.abs(d.v)}
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-ink-3 mt-3 flex gap-1.5">
          <Icon name="shield" size={13} className="shrink-0 mt-px text-accent" />
          Escalation keywords always reach you, at every level.
        </p>
      </div>
    </Card>
  );
}

/* ── Client list ────────────────────────────────────────────────────────── */

function ClientList({ clients, loading, error, onRetry }: { clients: ClientSummary[]; loading: boolean; error: Error | null; onRetry: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("attention");
  const [q, setQ] = useState("");

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const xs = clients.filter((c) => {
      if (filter === "attention" && !needsAttention(c)) return false;
      if (["0", "1", "2"].includes(filter) && c.autonomyLevel !== Number(filter)) return false;
      if (needle && !`${c.name} ${c.company ?? ""} ${c.email}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    return xs.sort((a, b) =>
      sort === "outstanding" ? b.outstanding - a.outstanding
      : sort === "trust" ? b.trustScore - a.trustScore
      : sort === "name" ? a.name.localeCompare(b.name)
      : attentionRank(b) - attentionRank(a) || b.outstanding - a.outstanding);
  }, [clients, filter, sort, q]);

  const attentionCount = clients.filter(needsAttention).length;

  return (
    <section aria-labelledby="clients-h">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 id="clients-h" className="font-display text-[28px] leading-none text-ink">Clients</h2>
          <p className="text-[13px] text-ink-3 mt-1.5">{plural(clients.length, "relationship")} · {attentionCount} need attention</p>
        </div>
        <ButtonLink href="/clients/new" variant="secondary" size="sm" icon="plus">Add client</ButtonLink>
      </div>

      <div className="flex flex-col md:flex-row md:items-center gap-2.5 mb-4 min-w-0">
        <Segmented<Filter> label="Filter clients" value={filter} onChange={setFilter} size="sm" className="max-w-full overflow-x-auto self-start"
          options={[
            { value: "all", label: "All" },
            { value: "attention", label: <span className="inline-flex items-center gap-1.5 whitespace-nowrap">Needs you {attentionCount > 0 && <CountPill n={attentionCount} className="h-4 min-w-4 text-[10px]" />}</span> },
            ...LEVELS.map((l) => ({ value: String(l.level) as Filter, label: l.short, hint: l.label })),
          ]} />
        <div className="flex gap-2.5 md:ml-auto">
          <div className="relative flex-1 md:w-60">
            <Icon name="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" />
            <label htmlFor="client-search" className="sr-only">Search clients</label>
            <Input id="client-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search clients" className="pl-9 h-9" />
          </div>
          <label htmlFor="client-sort" className="sr-only">Sort clients</label>
          <Select id="client-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 w-40">
            <option value="attention">Needs attention</option>
            <option value="outstanding">Outstanding</option>
            <option value="trust">Trust score</option>
            <option value="name">Name</option>
          </Select>
        </div>
      </div>

      {error ? <ErrorState error={error} onRetry={onRetry} />
        : loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[188px] rounded-2xl" />)}</div>
        ) : clients.length === 0 ? (
          <Card><EmptyState icon="users" title="No clients yet" body="Add a client and Collect starts in observe-only mode, drafting every message for your approval."
            action={<ButtonLink href="/clients/new" icon="plus">Add your first client</ButtonLink>} /></Card>
        ) : visible.length === 0 ? (
          <Card><EmptyState icon="search" title="No matches" body="No clients fit this filter." className="py-10" /></Card>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {visible.map((c, i) => <li key={c.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}><ClientCard c={c} /></li>)}
          </ul>
        )}
    </section>
  );
}

function ClientCard({ c }: { c: ClientSummary }) {
  const overdueDays = c.lastInvoiceStatus === "overdue" && c.lastInvoiceDueDate ? daysSince(c.lastInvoiceDueDate) : null;
  return (
    <Link href={`/clients/${c.id}`}
      className="group block h-full rounded-2xl bg-surface border border-line shadow-sm p-5 transition-all hover:shadow-md hover:border-line-strong hover:-translate-y-px">
      <div className="flex items-start gap-3">
        <Avatar name={c.name} size={40} />
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-ink truncate">{c.name}</p>
          <p className="text-[13px] text-ink-3 truncate">{c.company ?? c.email}</p>
        </div>
        {c.pendingDrafts > 0 && (
          <span className="inline-flex items-center gap-1 h-6 px-2 rounded-full bg-warn-soft text-xs font-medium text-ink-2">
            <Icon name="edit" size={11} className="text-warn" />{c.pendingDrafts}<span className="sr-only"> drafts waiting</span>
          </span>
        )}
      </div>

      <div className="flex items-end justify-between mt-5">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">Outstanding</p>
          <p className={cx("text-2xl font-semibold tracking-tight tabular mt-0.5", c.outstanding > 0 ? "text-ink" : "text-ink-3")}>
            {money(c.outstanding)}
          </p>
        </div>
        <div className="text-right">
          <InvoiceStatusBadge status={c.lastInvoiceStatus} />
          {overdueDays != null && overdueDays > 0 && <p className="text-xs text-danger mt-1 tabular">{overdueDays} days late</p>}
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-line">
        <div className="flex items-center justify-between mb-2">
          <LevelBadge level={c.autonomyLevel} pinned={c.manualOverride} />
          <span className="text-sm font-semibold tabular text-ink">{c.trustScore}<span className="text-ink-3 font-normal text-xs">/100</span></span>
        </div>
        <TrustMeter score={c.trustScore} level={c.autonomyLevel} />
        {c.manualOverride
          ? <p className="text-xs text-ink-3 mt-2 flex items-center gap-1"><Icon name="pin" size={11} />Pinned at {LEVELS[c.autonomyLevel]?.short ?? "L0"} by you</p>
          : <NextLevelHint score={c.trustScore} className="mt-2" />}
      </div>
    </Link>
  );
}
