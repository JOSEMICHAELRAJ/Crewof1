"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, notifyInboxChanged, useApi } from "@/lib/ui/api";
import { cx, longDate, money, relative } from "@/lib/ui/format";
import { levelMeta, scoreToLevel, TRUST_DELTAS } from "@/lib/ui/levels";
import type { ApproveResult, InboxMessage, ThreadMessage } from "@/lib/ui/types";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { Avatar, Button, ButtonLink, Card, EmptyState, ErrorState, Kbd, Page, PageHeader, Skeleton, Textarea } from "@/components/ui/primitives";
import { InvoiceStatusBadge, LevelBadge, SituationBadge } from "@/components/domain/trust";

type Kind = "escalated" | "draft";
interface Item { m: InboxMessage; kind: Kind }

export default function InboxPage() {
  const escalated = useApi<InboxMessage[]>("/api/messages?status=escalated");
  const drafted = useApi<InboxMessage[]>("/api/messages?status=drafted");
  const toast = useToast();

  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const items: Item[] = useMemo(() => [
    ...(escalated.data ?? []).map((m) => ({ m, kind: "escalated" as const })),
    ...(drafted.data ?? []).map((m) => ({ m, kind: "draft" as const })),
  ].filter((i) => !hidden.has(i.m.id)), [escalated.data, drafted.data, hidden]);

  const loading = (escalated.loading && !escalated.data) || (drafted.loading && !drafted.data);
  const error = escalated.error ?? drafted.error;
  const reloadAll = useCallback(async () => { await Promise.all([escalated.reload(), drafted.reload()]); notifyInboxChanged(); },
    [escalated, drafted]);

  // Initial selection from ?m=… (read directly to avoid a Suspense boundary for useSearchParams)
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("m");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL on mount
    if (m) { setSelectedId(m); setMobileDetail(true); }
  }, []);

  // Keep a valid selection
  useEffect(() => {
    if (loading) return;
    /* eslint-disable react-hooks/set-state-in-effect -- keep the selection valid as items change */
    if (!items.length) { setSelectedId(null); return; }
    if (!selectedId || !items.some((i) => i.m.id === selectedId)) setSelectedId(items[0].m.id);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [items, selectedId, loading]);

  const index = items.findIndex((i) => i.m.id === selectedId);
  const current = index >= 0 ? items[index] : null;

  const select = useCallback((id: string) => { setSelectedId(id); setEditing(false); setMobileDetail(true); }, []);
  const move = useCallback((d: 1 | -1) => {
    if (!items.length) return;
    const next = items[Math.max(0, Math.min(items.length - 1, (index < 0 ? 0 : index) + d))];
    setSelectedId(next.m.id); setEditing(false);
  }, [items, index]);

  const advanceFrom = (id: string) => {
    const i = items.findIndex((x) => x.m.id === id);
    const next = items[i + 1] ?? items[i - 1];
    setSelectedId(next ? next.m.id : null);
    setEditing(false);
  };

  /* ── actions ── */

  async function approve(item: Item, edited?: string) {
    setBusy(true);
    try {
      const res = await api<ApproveResult>(`/api/messages/${item.m.id}/approve`, { method: "POST", json: edited ? { editedContent: edited } : {} });
      advanceFrom(item.m.id);
      setHidden((h) => new Set(h).add(item.m.id));
      if (res.leveledUp) {
        toast.push({ tone: "celebrate", title: `${item.m.client.name} moved up to ${levelMeta(res.newLevel).short} · ${levelMeta(res.newLevel).label}`,
          body: res.hearing ? `Trust Court verdict: ${res.hearing.verdict.toLowerCase()}. Score ${res.newScore}.` : `Trust score is now ${res.newScore}.`, duration: 6000 });
      } else if (res.leveledDown) {
        toast.push({ tone: "danger", title: `${item.m.client.name} dropped to ${levelMeta(res.newLevel).short}`, body: `Trust score is now ${res.newScore}.` });
      } else {
        toast.push({ tone: "success", title: edited ? "Edited message sent" : "Message approved and sent",
          body: `${item.m.client.name} · trust ${res.newScore} (${edited ? "+" + TRUST_DELTAS.APPROVED_EDITED : "+" + TRUST_DELTAS.APPROVED_UNEDITED})` });
      }
      await reloadAll();
    } catch (e) {
      toast.push({ tone: "danger", title: "Couldn't send the message", body: (e as Error).message });
    } finally { setBusy(false); }
  }

  function reject(item: Item) {
    // Optimistic: hide now, commit after the undo window closes.
    advanceFrom(item.m.id);
    setHidden((h) => new Set(h).add(item.m.id));
    const restore = () => setHidden((h) => { const n = new Set(h); n.delete(item.m.id); return n; });
    toast.push({
      title: "Draft rejected",
      body: `${item.m.client.name} · trust ${TRUST_DELTAS.REJECTED}`,
      duration: 5000,
      action: { label: "Undo", onClick: () => { restore(); setSelectedId(item.m.id); } },
      onExpire: async () => {
        try {
          await api(`/api/messages/${item.m.id}/reject`, { method: "POST" });
          await reloadAll();
        } catch (e) {
          restore();
          toast.push({ tone: "danger", title: "Couldn't reject the draft", body: (e as Error).message });
        }
      },
    });
  }

  async function resolve(item: Item) {
    setBusy(true);
    try {
      await api(`/api/messages/${item.m.id}/resolve`, { method: "POST", json: {} });
      advanceFrom(item.m.id);
      setHidden((h) => new Set(h).add(item.m.id));
      toast.push({ tone: "success", title: "Escalation resolved", body: `${item.m.client.name} · no trust change` });
      await reloadAll();
    } catch (e) {
      const notThere = e instanceof ApiError && (e.status === 404 || e.status === 405);
      toast.push({ tone: "danger", title: notThere ? "Resolving isn't available yet" : "Couldn't resolve",
        body: notThere ? "Open the conversation to handle it with the client directly." : (e as Error).message });
    } finally { setBusy(false); }
  }

  /* ── keyboard ── */
  const handlers = useRef({ approve, reject, move });
  useEffect(() => { handlers.current = { approve, reject, move }; });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "j" || e.key === "ArrowDown") { e.preventDefault(); handlers.current.move(1); }
      else if (e.key === "k" || e.key === "ArrowUp") { e.preventDefault(); handlers.current.move(-1); }
      else if (current?.kind === "draft" && !busy && !editing) {
        if (e.key === "a") { e.preventDefault(); void handlers.current.approve(current); }
        else if (e.key === "e") { e.preventDefault(); setDraft(current.m.content); setEditing(true); }
        else if (e.key === "r") { e.preventDefault(); handlers.current.reject(current); }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, busy, editing]);

  const escCount = items.filter((i) => i.kind === "escalated").length;
  const draftCount = items.length - escCount;

  return (
    <Page>
      <PageHeader eyebrow="Inbox" title="Review queue"
        subtitle={loading ? "Loading…" : items.length
          ? <>{escCount > 0 && <><span className="text-danger font-medium">{escCount} escalated</span> · </>}{draftCount} draft{draftCount === 1 ? "" : "s"} waiting for your approval.</>
          : "Nothing waiting. Collect keeps working in the background."}
        actions={
          <div className="hidden md:flex items-center gap-1.5 text-xs text-ink-3">
            <Icon name="keyboard" size={14} /> <Kbd>J</Kbd><Kbd>K</Kbd> move · <Kbd>A</Kbd> approve · <Kbd>E</Kbd> edit · <Kbd>R</Kbd> reject
          </div>
        } />

      {error ? <ErrorState error={error} onRetry={reloadAll} /> : loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4">
          <div className="flex flex-col gap-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
          <Skeleton className="h-[420px] rounded-2xl" />
        </div>
      ) : items.length === 0 ? (
        <Card><EmptyState icon="check-circle" title="Inbox zero"
          body="Collect will draft new messages as invoices come due, and anything sensitive will land here first."
          action={<ButtonLink href="/simulate" variant="secondary" icon="flask">Try the sandbox</ButtonLink>} /></Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 items-start">
          {/* list */}
          <nav aria-label="Messages" className={cx("flex flex-col gap-1.5", mobileDetail && "hidden lg:flex")}>
            {escCount > 0 && <ListHeading tone="danger">Escalated · needs you</ListHeading>}
            {items.map((it, i) => (
              <div key={it.m.id}>
                {i === escCount && escCount > 0 && <ListHeading>Drafts</ListHeading>}
                <ListRow item={it} active={it.m.id === selectedId} onSelect={() => select(it.m.id)} />
              </div>
            ))}
          </nav>

          {/* detail */}
          {current && (
            <div className={cx("lg:sticky lg:top-6", !mobileDetail && "hidden lg:block")}>
              <button type="button" onClick={() => setMobileDetail(false)}
                className="lg:hidden inline-flex items-center gap-1.5 text-[13px] text-ink-3 mb-3">
                <Icon name="arrow-left" size={14} /> All messages
              </button>
              <Detail key={current.m.id} item={current} busy={busy} editing={editing} draft={draft}
                position={`${index + 1} of ${items.length}`}
                onEdit={() => { setDraft(current.m.content); setEditing(true); }}
                onCancelEdit={() => setEditing(false)} onDraft={setDraft}
                onApprove={(edited) => approve(current, edited)} onReject={() => reject(current)} onResolve={() => resolve(current)} />
            </div>
          )}
        </div>
      )}
    </Page>
  );
}

function ListHeading({ children, tone }: { children: React.ReactNode; tone?: "danger" }) {
  return (
    <p className={cx("px-1 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] flex items-center gap-1.5", tone === "danger" ? "text-danger" : "text-ink-3")}>
      {tone === "danger" && <Icon name="alert" size={12} />}{children}
    </p>
  );
}

function ListRow({ item, active, onSelect }: { item: Item; active: boolean; onSelect: () => void }) {
  const { m, kind } = item;
  return (
    <button type="button" onClick={onSelect} aria-current={active ? "true" : undefined}
      className={cx(
        "w-full text-left flex gap-3 rounded-xl border p-3 transition-all",
        active ? "bg-surface border-line-strong shadow-md" : "bg-transparent border-transparent hover:bg-surface hover:border-line",
        kind === "escalated" && !active && "bg-danger-soft/60",
      )}>
      <span className="relative">
        <Avatar name={m.client.name} size={34} />
        {kind === "escalated" && <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-danger ring-2 ring-surface" aria-hidden="true" />}
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-ink truncate">{m.client.name}</span>
          <span className="text-[11px] text-ink-3 shrink-0">{relative(m.createdAt)}</span>
        </span>
        <span className="text-[13px] text-ink-3 line-clamp-2 mt-0.5">{m.content}</span>
        <span className="flex items-center gap-2 mt-1.5 text-[11px] text-ink-3">
          <span className="font-medium text-ink-2 tabular">{money(m.invoice.amount - (m.invoice.amountPaid ?? 0))}</span>
          {m.daysOverdue > 0 && <span className="text-danger tabular">{m.daysOverdue}d overdue</span>}
          <span className="ml-auto">{levelMeta(m.client.autonomyLevel).short}</span>
        </span>
      </span>
    </button>
  );
}

function whyNeedsYou(item: Item): string {
  const { m, kind } = item;
  if (kind === "escalated") return m.escalationReason ?? "The client's message matched an escalation trigger, so the agent stopped and handed it to you.";
  if (m.escalationReason) return m.escalationReason;
  const lvl = m.client.autonomyLevel;
  if (lvl === 0) return "Observe-only client: every message needs your approval until trust is earned.";
  if (m.situationType === "negotiation" || lvl === 1) return "Negotiations need your sign-off at L1. Routine reminders send on their own.";
  return "This reply goes beyond the boundaries you set for the agent.";
}

function Detail({ item, busy, editing, draft, position, onEdit, onCancelEdit, onDraft, onApprove, onReject, onResolve }: {
  item: Item; busy: boolean; editing: boolean; draft: string; position: string;
  onEdit: () => void; onCancelEdit: () => void; onDraft: (s: string) => void;
  onApprove: (edited?: string) => void; onReject: () => void; onResolve: () => void;
}) {
  const { m, kind } = item;
  const thread = useApi<ThreadMessage[]>(`/api/messages?clientId=${m.client.id}`);
  const lastClientMsg = useMemo(() => (thread.data ?? [])
    .filter((x) => x.sender === "client" && new Date(x.createdAt) <= new Date(m.createdAt))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0], [thread.data, m.createdAt]);

  const taRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const ta = taRef.current;
    if (editing && ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }, [editing]);
  useEffect(() => {
    const ta = taRef.current;
    if (ta) { ta.style.height = "auto"; ta.style.height = `${ta.scrollHeight}px`; }
  }, [draft, editing]);

  const score = m.client.trustScore;
  const impact = (delta: number) => {
    const next = Math.max(0, Math.min(100, score + delta));
    const from = scoreToLevel(score), to = scoreToLevel(next);
    return { next, delta, change: to !== from ? (to > from ? `unlocks ${levelMeta(to).short}` : `drops to ${levelMeta(to).short}`) : null };
  };
  const ai = impact(TRUST_DELTAS.APPROVED_UNEDITED), ei = impact(TRUST_DELTAS.APPROVED_EDITED), ri = impact(TRUST_DELTAS.REJECTED);
  const balance = m.invoice.amount - (m.invoice.amountPaid ?? 0);

  return (
    <Card className={cx("overflow-hidden animate-fade-up", kind === "escalated" && "border-danger-line")}>
      {kind === "escalated" && <div className="h-1 bg-danger" aria-hidden="true" />}
      <div className="px-5 sm:px-6 pt-5 pb-4 flex items-start gap-3 border-b border-line">
        <Avatar name={m.client.name} size={44} />
        <div className="flex-1 min-w-0">
          <Link href={`/clients/${m.client.id}`} className="text-lg font-semibold text-ink hover:underline underline-offset-2">{m.client.name}</Link>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <LevelBadge level={m.client.autonomyLevel} />
            <span className="text-xs text-ink-3 tabular">Trust {score}/100</span>
            <SituationBadge type={m.situationType} />
          </div>
        </div>
        <span className="text-xs text-ink-3 shrink-0 tabular">{position}</span>
      </div>

      {/* invoice context */}
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-line border-b border-line">
        {[
          { k: "Invoice", v: m.invoice.description },
          { k: "Balance", v: money(balance) },
          { k: "Due", v: longDate(m.invoice.dueDate) },
          { k: "Status", v: <span className="inline-flex items-center gap-2"><InvoiceStatusBadge status={m.invoice.status} />{m.daysOverdue > 0 && <span className="text-xs text-danger tabular">{m.daysOverdue}d</span>}</span> },
        ].map((x) => (
          <div key={x.k} className="bg-subtle px-5 py-3 min-w-0">
            <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-3">{x.k}</dt>
            <dd className="text-[13px] font-medium text-ink mt-0.5 truncate">{x.v}</dd>
          </div>
        ))}
      </dl>

      <div className="px-5 sm:px-6 py-5 flex flex-col gap-4">
        <div className={cx("flex gap-2.5 rounded-xl px-3.5 py-3 text-[13px]", kind === "escalated" ? "bg-danger-soft text-ink" : "bg-subtle text-ink-2 border border-line")}>
          <Icon name={kind === "escalated" ? "alert" : "info"} size={16} className={cx("shrink-0 mt-px", kind === "escalated" ? "text-danger" : "text-ink-3")} />
          <p><span className="font-semibold text-ink">{kind === "escalated" ? "Why this was escalated. " : "Why this needs you. "}</span>{whyNeedsYou(item)}</p>
        </div>

        {/* client context */}
        {thread.loading && !thread.data ? <Skeleton className="h-16 rounded-2xl w-3/4" /> : lastClientMsg && (
          <div>
            <p className="text-xs text-ink-3 mb-1.5 flex items-center gap-1.5"><Icon name="user" size={12} /> {m.client.name} wrote · {relative(lastClientMsg.createdAt)}</p>
            <div className="rounded-2xl rounded-tl-md bg-info-soft px-4 py-3 text-sm text-ink leading-relaxed max-w-[90%] whitespace-pre-wrap">{lastClientMsg.content}</div>
          </div>
        )}

        {/* agent draft */}
        <div>
          <p className="text-xs text-ink-3 mb-1.5 flex items-center gap-1.5">
            <Icon name="bot" size={12} /> {kind === "escalated" ? "Agent's note to you" : editing ? "Editing the agent's draft" : "Agent's draft reply"}
          </p>
          {editing ? (
            <>
              <label htmlFor="draft-edit" className="sr-only">Edit draft</label>
              <Textarea id="draft-edit" ref={taRef} value={draft} onChange={(e) => onDraft(e.target.value)} rows={5}
                className="min-h-[140px] text-[14.5px] bg-surface"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (draft.trim()) onApprove(draft.trim()); }
                  if (e.key === "Escape") { e.preventDefault(); onCancelEdit(); }
                }} />
            </>
          ) : (
            <div className={cx("rounded-2xl px-4 py-3.5 text-[14.5px] leading-relaxed whitespace-pre-wrap",
              kind === "escalated" ? "bg-danger-soft/70 border border-danger-line text-ink" : "bg-accent-soft text-ink rounded-tr-md")}>
              {m.content}
            </div>
          )}
        </div>
      </div>

      {/* actions */}
      <div className="px-5 sm:px-6 py-4 border-t border-line bg-subtle flex flex-wrap items-center gap-2">
        {kind === "escalated" ? (
          <>
            <Button icon="check" loading={busy} onClick={onResolve}>Mark resolved</Button>
            <Link href={`/clients/${m.client.id}`} className="inline-flex items-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-surface border border-line text-ink hover:border-line-strong shadow-sm">
              <Icon name="message" size={16} /> Open conversation
            </Link>
            <p className="w-full text-xs text-ink-3 mt-1">The agent won&rsquo;t reply to this client until you step in. Resolving doesn&rsquo;t change trust.</p>
          </>
        ) : editing ? (
          <>
            <Button icon="send" loading={busy} disabled={!draft.trim()} onClick={() => onApprove(draft.trim())}>
              Send edited <Kbd className="ml-1 bg-white/15 border-white/20 text-on-accent/90 shadow-none">⌘↵</Kbd>
            </Button>
            <Button variant="ghost" onClick={onCancelEdit}>Cancel</Button>
            <ImpactNote {...ei} label="Edited approval" />
          </>
        ) : (
          <>
            <Button icon="send" loading={busy} onClick={() => onApprove()}>
              Approve &amp; send <Kbd className="ml-1 bg-white/15 border-white/20 text-on-accent/90 shadow-none">A</Kbd>
            </Button>
            <Button variant="secondary" icon="edit" disabled={busy} onClick={onEdit}>Edit <Kbd className="ml-1">E</Kbd></Button>
            <Button variant="danger-ghost" icon="x" disabled={busy} onClick={onReject} className="sm:ml-auto">Reject <Kbd className="ml-1">R</Kbd></Button>
            <div className="w-full flex flex-wrap gap-x-4 gap-y-1 mt-1">
              <ImpactNote {...ai} label="Approve" />
              <ImpactNote {...ei} label="Edit" />
              <ImpactNote {...ri} label="Reject" />
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function ImpactNote({ label, delta, next, change }: { label: string; delta: number; next: number; change: string | null }) {
  return (
    <p className="text-xs text-ink-3 tabular">
      {label}{" "}
      <span className={cx("font-semibold", delta >= 0 ? "text-good" : "text-danger")}>{delta > 0 ? "+" : "−"}{Math.abs(delta)}</span>
      {" "}→ {next}
      {change && <span className={cx("ml-1 font-semibold", delta >= 0 ? "text-good" : "text-danger")}>· {change}</span>}
    </p>
  );
}
