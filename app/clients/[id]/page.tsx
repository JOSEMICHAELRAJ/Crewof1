"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError, notifyInboxChanged, useApi } from "@/lib/ui/api";
import { cx, longDate, money, relative } from "@/lib/ui/format";
import { LEVELS, levelMeta, scoreToLevel, STARTING_SCORE } from "@/lib/ui/levels";
import type { ClientDetail, InvoiceRow, TrustHearing } from "@/lib/ui/types";
import type { TonePreference } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import {
  Avatar, Button, ButtonLink, Card, CardHeader, EmptyState, ErrorState, Field, Input, Page, Segmented, Skeleton,
} from "@/components/ui/primitives";
import { InvoiceStatusBadge, Ladder, LevelBadge, NextLevelHint, TrustMeter } from "@/components/domain/trust";
import { TrustChart, type TrustPoint } from "@/components/domain/TrustChart";
import { MessageBubble } from "@/components/domain/conversation";
import { HearingRow, VerdictCard } from "@/components/domain/court";

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const client = useApi<ClientDetail>(`/api/clients/${id}`);
  const hearings = useApi<TrustHearing[]>(`/api/clients/${id}/trust-hearings`);

  if (client.error) {
    const notFound = client.error instanceof ApiError && client.error.status === 404;
    return (
      <Page width="medium">
        {notFound ? (
          <Card>
            <EmptyState icon="users" title="Client not found" body="This client may have been removed, or the link is wrong."
              action={<ButtonLink href="/" variant="secondary" icon="arrow-left">Back to overview</ButtonLink>} />
          </Card>
        ) : <ErrorState error={client.error} onRetry={client.reload} />}
      </Page>
    );
  }

  if (!client.data) {
    return (
      <Page>
        <Skeleton className="h-4 w-24 mb-6" />
        <div className="flex items-center gap-4 mb-8"><Skeleton className="size-16 rounded-full" /><div><Skeleton className="h-9 w-64" /><Skeleton className="h-4 w-40 mt-2" /></div></div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4"><Skeleton className="lg:col-span-2 h-[380px] rounded-2xl" /><Skeleton className="h-[380px] rounded-2xl" /></div>
      </Page>
    );
  }

  const c = client.data;
  const reloadAll = async () => { await Promise.all([client.reload(), hearings.reload()]); notifyInboxChanged(); };
  const outstanding = c.invoices.filter((i) => !["paid", "draft"].includes(i.status)).reduce((a, i) => a + i.amount - i.amountPaid, 0);

  return (
    <Page>
      <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink mb-5 transition-colors"
        onClick={(e) => { if (window.history.length > 1) { e.preventDefault(); window.history.back(); } }}>
        <Icon name="arrow-left" size={14} /> Back
      </Link>

      <header className="flex flex-wrap items-center gap-4 mb-8 animate-fade-up">
        <Avatar name={c.name} size={64} />
        <div className="flex-1 min-w-0">
          <h1 className="font-display text-[36px] sm:text-[42px] leading-none tracking-[-0.01em] text-ink">{c.name}</h1>
          <p className="text-[14px] text-ink-3 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {c.company && <span className="text-ink-2 font-medium">{c.company}</span>}
            <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 hover:text-ink"><Icon name="mail" size={13} />{c.email}</a>
          </p>
        </div>
        <div className="flex items-center gap-6">
          <div className="text-right">
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">Outstanding</p>
            <p className="text-2xl font-semibold tabular text-ink">{money(outstanding)}</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">Autonomy</p>
            <div className="mt-1"><LevelBadge level={c.autonomyLevel} size="md" pinned={c.manualOverride} /></div>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <TrustPanel c={c} className="lg:col-span-2" />
        <AutonomyCard c={c} onChanged={reloadAll} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <Conversation c={c} className="lg:col-span-2" />
        <div className="flex flex-col gap-4">
          <InvoicesCard c={c} onChanged={reloadAll} />
          <BoundariesCard c={c} onChanged={client.reload} />
        </div>
      </div>

      <TrustCourt clientId={c.id} hearings={hearings.data ?? []} loading={hearings.loading && !hearings.data} onConvened={reloadAll} />
    </Page>
  );
}

/* ── Trust panel ────────────────────────────────────────────────────────── */

function TrustPanel({ c, className }: { c: ClientDetail; className?: string }) {
  const points: TrustPoint[] = useMemo(() => {
    const series = c.trustSeries ?? [];
    const start: TrustPoint = { score: c.trustSeriesStart ?? STARTING_SCORE, delta: null, reason: "Relationship started", date: series[0]?.createdAt ?? new Date().toISOString() };
    return [start, ...series.map((e) => ({ score: e.scoreAfter, delta: e.delta, reason: e.reason, date: e.createdAt }))];
  }, [c.trustSeries, c.trustSeriesStart]);
  const recent = [...(c.trustSeries ?? [])].reverse();
  const [now] = useState(() => Date.now()); // captured once; Date.now() is impure during render
  const last7 = (c.trustSeries ?? []).filter((e) => now - +new Date(e.createdAt) < 7 * 864e5).reduce((a, e) => a + e.delta, 0);

  return (
    <Card className={className}>
      <CardHeader icon="trending" title="Trust score" subtitle="How much autonomy this relationship has earned" />
      <div className="px-5 pb-5">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2 mb-4">
          <p className="text-[52px] font-semibold tracking-tight leading-none tabular text-ink">
            {c.trustScore}<span className="text-xl text-ink-3 font-normal">/100</span>
          </p>
          <div className="pb-1.5">
            {last7 !== 0 && (
              <p className={cx("text-sm font-semibold tabular inline-flex items-center gap-1", last7 > 0 ? "text-good" : "text-danger")}>
                <Icon name={last7 > 0 ? "trending" : "alert"} size={14} />{last7 > 0 ? "+" : "−"}{Math.abs(last7)} this week
              </p>
            )}
            <NextLevelHint score={c.trustScore} />
          </div>
          <TrustMeter score={c.trustScore} level={scoreToLevel(c.trustScore)} showLabels className="flex-1 min-w-[200px] pb-1" />
        </div>
        <TrustChart points={points} />

        <details className="mt-4 group rounded-xl border border-line">
          <summary className="flex items-center justify-between px-4 h-10 cursor-pointer list-none text-[13px] font-medium text-ink-2 hover:text-ink">
            Score history · {recent.length} events
            <Icon name="chevron-down" size={14} className="transition-transform group-open:rotate-180" />
          </summary>
          {recent.length === 0 ? <p className="px-4 pb-4 text-[13px] text-ink-3">No trust events yet.</p> : (
            <div className="max-h-64 overflow-y-auto border-t border-line">
              <table className="w-full text-[13px]">
                <thead className="sticky top-0 bg-subtle text-[11px] uppercase tracking-wider text-ink-3">
                  <tr><th className="text-left font-medium px-4 py-2">When</th><th className="text-left font-medium px-4 py-2">Reason</th>
                    <th className="text-right font-medium px-4 py-2">Change</th><th className="text-right font-medium px-4 py-2">Score</th></tr>
                </thead>
                <tbody>
                  {recent.map((e) => (
                    <tr key={e.id} className="border-t border-line">
                      <td className="px-4 py-2 text-ink-3 whitespace-nowrap">{relative(e.createdAt)}</td>
                      <td className="px-4 py-2 text-ink-2 capitalize">{e.reason}</td>
                      <td className={cx("px-4 py-2 text-right font-semibold tabular", e.delta >= 0 ? "text-good" : "text-danger")}>{e.delta > 0 ? "+" : "−"}{Math.abs(e.delta)}</td>
                      <td className="px-4 py-2 text-right tabular text-ink">{e.scoreAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>
      </div>
    </Card>
  );
}

/* ── Autonomy (ladder + pin) ────────────────────────────────────────────── */

function AutonomyCard({ c, onChanged }: { c: ClientDetail; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const value: "auto" | 0 | 1 | 2 = c.manualOverride ? (c.autonomyLevel as 0 | 1 | 2) : "auto";

  async function choose(v: "auto" | 0 | 1 | 2) {
    if (v === value) return;
    setSaving(true);
    try {
      await api(`/api/clients/${c.id}`, {
        method: "PATCH",
        json: v === "auto" ? { manualOverride: false, autonomyLevel: scoreToLevel(c.trustScore) } : { manualOverride: true, autonomyLevel: v },
      });
      toast.push({ tone: "success", title: v === "auto" ? "Level unpinned" : `Pinned to ${levelMeta(v).short} · ${levelMeta(v).label}`,
        body: v === "auto" ? "The trust score decides again." : "The score keeps moving underneath." });
      await onChanged();
    } catch (e) {
      toast.push({ tone: "danger", title: "Couldn't change autonomy", body: (e as Error).message });
    } finally { setSaving(false); }
  }

  return (
    <Card>
      <CardHeader icon="ladder" title="Autonomy" subtitle={c.manualOverride ? "Pinned by you" : "Set by the trust score"} />
      <div className="px-5 pb-5 flex flex-col gap-4">
        <Ladder level={c.autonomyLevel} score={c.trustScore} />
        <div>
          <p className="text-[13px] font-medium text-ink mb-2 flex items-center gap-1.5">
            <Icon name="pin" size={13} className="text-ink-3" /> Override
          </p>
          <Segmented<"auto" | 0 | 1 | 2> label="Autonomy override" value={value} onChange={choose} className={cx("w-full", saving && "opacity-60 pointer-events-none")}
            options={[{ value: "auto", label: "Auto", hint: "Let the score decide" }, ...LEVELS.map((l) => ({ value: l.level, label: l.short, hint: l.label }))]} />
          <p className="text-xs text-ink-3 mt-2">Pinning fixes the level regardless of score. Escalations still always reach you.</p>
        </div>
      </div>
    </Card>
  );
}

/* ── Boundaries (per-client overrides) ──────────────────────────────────── */

const TONES: TonePreference[] = ["friendly", "firm", "formal"];

function BoundariesCard({ c, onChanged }: { c: ClientDetail; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const d = c.freelancer;
  const initial = useMemo(() => ({
    discount: c.maxDiscountPctOverride, delay: c.maxDelayDaysOverride, tone: c.toneOverride,
  }), [c.maxDiscountPctOverride, c.maxDelayDaysOverride, c.toneOverride]);
  const [f, setF] = useState(initial);
  const [saving, setSaving] = useState(false);
  // Re-sync the form when the saved values change (e.g. after save or reload).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setF(initial), [initial]);
  const dirty = f.discount !== initial.discount || f.delay !== initial.delay || f.tone !== initial.tone;

  async function save() {
    setSaving(true);
    try {
      await api(`/api/clients/${c.id}`, { method: "PATCH", json: { maxDiscountPctOverride: f.discount, maxDelayDaysOverride: f.delay, toneOverride: f.tone } });
      toast.push({ tone: "success", title: "Boundaries saved", body: `Applies to ${c.name} only.` });
      await onChanged();
    } catch (e) {
      toast.push({ tone: "danger", title: "Couldn't save boundaries", body: (e as Error).message });
    } finally { setSaving(false); }
  }

  return (
    <Card>
      <CardHeader icon="shield" title="Boundaries" subtitle="Limits for this client. Unset uses your defaults." />
      <div className="px-5 pb-5 flex flex-col gap-4">
        <OverrideSlider label="Max discount" unit="%" min={0} max={50} step={5} value={f.discount} fallback={d.defaultMaxDiscountPct}
          onChange={(v) => setF({ ...f, discount: v })} />
        <OverrideSlider label="Max delay" unit=" days" min={0} max={60} step={1} value={f.delay} fallback={d.defaultMaxDelayDays}
          onChange={(v) => setF({ ...f, delay: v })} />
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-[13px] font-medium text-ink">Tone</p>
            {f.tone && <button type="button" className="text-xs text-accent hover:underline" onClick={() => setF({ ...f, tone: null })}>Use default</button>}
          </div>
          <Segmented<TonePreference> label="Tone" value={f.tone ?? null} onChange={(t) => setF({ ...f, tone: t })} size="sm" className="w-full"
            options={TONES.map((t) => ({ value: t, label: <span className="capitalize">{t}</span> }))} />
          {!f.tone && <p className="text-xs text-ink-3 mt-1.5">Using your default: <span className="capitalize">{d.defaultTone}</span></p>}
        </div>
        {dirty && (
          <div className="flex gap-2 animate-fade-up">
            <Button size="sm" loading={saving} onClick={save}>Save boundaries</Button>
            <Button size="sm" variant="ghost" onClick={() => setF(initial)}>Discard</Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function OverrideSlider({ label, unit, min, max, step, value, fallback, onChange }: {
  label: string; unit: string; min: number; max: number; step: number; value: number | null; fallback: number; onChange: (v: number | null) => void;
}) {
  const id = label.replace(/\s/g, "-").toLowerCase();
  const custom = value != null;
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
        <span className="flex items-center gap-2">
          <span className={cx("text-sm font-semibold tabular", custom ? "text-ink" : "text-ink-3")}>{value ?? fallback}{unit}</span>
          {custom
            ? <button type="button" className="text-xs text-accent hover:underline" onClick={() => onChange(null)}>Use default</button>
            : <span className="text-[11px] text-ink-3 rounded bg-sunken px-1.5 py-0.5">default</span>}
        </span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value ?? fallback}
        onChange={(e) => onChange(Number(e.target.value))} className={cx("w-full", !custom && "opacity-60")} />
    </div>
  );
}

/* ── Conversation ───────────────────────────────────────────────────────── */

function Conversation({ c, className }: { c: ClientDetail; className?: string }) {
  const [invoiceFilter, setInvoiceFilter] = useState<string>("all");
  const msgs = c.messages.filter((m) => invoiceFilter === "all" || m.invoice.id === invoiceFilter);
  const invoicesWithMsgs = c.invoices.filter((i) => c.messages.some((m) => m.invoice.id === i.id));
  return (
    <Card className={className}>
      <CardHeader icon="message" title="Conversation" subtitle={`${c.messages.length} messages with ${c.name.split(" ")[0]}`}
        action={invoicesWithMsgs.length > 1 && (
          <>
            <label htmlFor="conv-filter" className="sr-only">Filter by invoice</label>
            <select id="conv-filter" value={invoiceFilter} onChange={(e) => setInvoiceFilter(e.target.value)}
              className="h-8 rounded-lg border border-line bg-surface text-[13px] px-2 text-ink-2 focus:outline-none focus:border-accent">
              <option value="all">All invoices</option>
              {invoicesWithMsgs.map((i) => <option key={i.id} value={i.id}>{i.description}</option>)}
            </select>
          </>
        )} />
      {msgs.length === 0 ? (
        <EmptyState icon="message" title="No messages yet" body="When an invoice becomes due, the agent drafts the first reminder." className="py-10" />
      ) : (
        <div className="px-4 sm:px-5 pb-5 flex flex-col gap-4 max-h-[640px] overflow-y-auto">
          {msgs.map((m) => <MessageBubble key={m.id} m={m} clientName={c.name} />)}
        </div>
      )}
    </Card>
  );
}

/* ── Invoices ───────────────────────────────────────────────────────────── */

function InvoicesCard({ c, onChanged }: { c: ClientDetail; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ description: "", amount: "", dueDate: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.description.trim()) errs.description = "Describe the work";
    const amt = Number(form.amount);
    if (!form.amount || !Number.isFinite(amt) || amt <= 0) errs.amount = "Enter an amount above 0";
    if (!form.dueDate) errs.dueDate = "Pick a due date";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await api("/api/invoices", { method: "POST", json: { clientId: c.id, amount: amt, description: form.description.trim(), dueDate: form.dueDate, status: "sent" } });
      toast.push({ tone: "success", title: "Invoice added", body: `${money(amt)} · ${form.description.trim()}` });
      setForm({ description: "", amount: "", dueDate: "" });
      setOpen(false);
      await onChanged();
    } catch (err) {
      toast.push({ tone: "danger", title: "Couldn't add invoice", body: (err as Error).message });
    } finally { setSaving(false); }
  }

  async function markPaid(inv: InvoiceRow) {
    setPaying(inv.id);
    try {
      const res = await api<{ trust?: { newScore?: number; leveledUp?: boolean; newLevel?: number } | null }>(`/api/invoices/${inv.id}/mark-paid`, { method: "POST" });
      toast.push({
        tone: res.trust?.leveledUp ? "celebrate" : "success",
        title: `${inv.description} marked paid`,
        body: res.trust?.newScore != null ? `Trust score is now ${res.trust.newScore}${res.trust.leveledUp && res.trust.newLevel != null ? ` · reached ${levelMeta(res.trust.newLevel).short}` : ""}.` : undefined,
      });
      await onChanged();
    } catch (e) {
      const missing = e instanceof ApiError && (e.status === 404 || e.status === 405);
      toast.push({ tone: "danger", title: missing ? "Marking paid isn't available yet" : "Couldn't mark paid", body: missing ? undefined : (e as Error).message });
    } finally { setPaying(null); }
  }

  return (
    <Card>
      <CardHeader icon="file" title="Invoices" subtitle={`${c.invoices.length} total`}
        action={<Button size="sm" variant={open ? "ghost" : "secondary"} icon={open ? "x" : "plus"} onClick={() => setOpen(!open)}>{open ? "Close" : "New"}</Button>} />
      {open && (
        <form onSubmit={create} noValidate className="mx-5 mb-4 p-4 rounded-xl bg-subtle border border-line flex flex-col gap-3 animate-fade-up">
          <Field label="Description" error={errors.description}>
            {(p) => <Input {...p} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Brand identity — phase 2" />}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount" error={errors.amount}>
              {(p) => <Input {...p} type="number" min={1} step="any" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="2,400" />}
            </Field>
            <Field label="Due date" error={errors.dueDate}>
              {(p) => <Input {...p} type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />}
            </Field>
          </div>
          <Button type="submit" loading={saving} className="self-start">Add invoice</Button>
        </form>
      )}
      {c.invoices.length === 0 ? (
        <p className="px-5 pb-5 text-[13px] text-ink-3">No invoices yet.</p>
      ) : (
        <ul className="pb-2">
          {c.invoices.map((inv) => {
            const balance = inv.amount - inv.amountPaid;
            const canPay = !["paid", "draft"].includes(inv.status);
            return (
              <li key={inv.id} className="group px-5 py-3 border-t border-line flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-medium text-ink truncate">{inv.description}</p>
                  <p className="text-xs text-ink-3 mt-0.5">Due {longDate(inv.dueDate)}</p>
                  <div className="mt-1.5"><InvoiceStatusBadge status={inv.status} /></div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tabular text-ink">{money(inv.amount)}</p>
                  {inv.amountPaid > 0 && inv.status !== "paid" && <p className="text-xs text-ink-3 tabular">{money(balance)} left</p>}
                  {canPay && (
                    <Button size="sm" variant="ghost" icon="check" loading={paying === inv.id} onClick={() => markPaid(inv)} className="mt-1 -mr-2 h-7">
                      Mark paid
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ── Trust Court ────────────────────────────────────────────────────────── */

function TrustCourt({ clientId, hearings, loading, onConvened }: { clientId: string; hearings: TrustHearing[]; loading: boolean; onConvened: () => Promise<void> }) {
  const toast = useToast();
  const [convening, setConvening] = useState(false);
  const [step, setStep] = useState(0);
  const steps = ["Gathering evidence", "Hearing the prosecution", "Hearing the defense", "Reaching a verdict"];

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the progress animation when a hearing starts/stops
    if (!convening) { setStep(0); return; }
    const t = setInterval(() => setStep((s) => Math.min(steps.length - 1, s + 1)), 2200);
    return () => clearInterval(t);
  }, [convening, steps.length]);

  async function convene() {
    setConvening(true);
    try {
      const h = await api<TrustHearing>(`/api/clients/${clientId}/trust-hearing`, { method: "POST" });
      toast.push({ tone: h.verdict === "PROMOTE" ? "celebrate" : h.verdict === "DEMOTE" ? "danger" : "default",
        title: `Verdict: ${h.verdict.toLowerCase()}`, body: `${levelMeta(h.fromLevel).short} → ${levelMeta(h.toLevel).short}`, duration: 6000 });
      await onConvened();
    } catch (e) {
      toast.push({ tone: "danger", title: "The court couldn't convene", body: (e as Error).message });
    } finally { setConvening(false); }
  }

  const [latest, ...older] = hearings;
  return (
    <Card className="overflow-hidden">
      <div className="relative px-5 sm:px-6 pt-5 pb-4 flex flex-wrap items-start justify-between gap-3 bg-linear-to-br from-sunken to-transparent">
        <div className="flex items-start gap-3">
          <span className="grid place-items-center size-10 rounded-xl bg-sidebar text-sidebar-ink"><Icon name="scale" size={19} /></span>
          <div>
            <h2 className="font-display text-[26px] leading-none text-ink">Trust Court</h2>
            <p className="text-[13px] text-ink-3 mt-1.5 max-w-lg">Two AI advocates argue over this client&rsquo;s evidence and a judge rules on whether autonomy should change.</p>
          </div>
        </div>
        <Button icon="gavel" loading={convening} onClick={convene} variant="secondary">{convening ? "In session…" : "Convene hearing"}</Button>
      </div>

      {convening && (
        <ol className="px-5 sm:px-6 py-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-line" aria-live="polite">
          {steps.map((s, i) => (
            <li key={s} className={cx("flex items-center gap-2 text-[13px]", i < step ? "text-ink-2" : i === step ? "text-ink font-medium" : "text-ink-3")}>
              {i < step ? <Icon name="check" size={14} className="text-good" /> : i === step ? <span className="size-3.5 rounded-full border-2 border-accent border-t-transparent animate-spin" /> : <Icon name="circle" size={14} />}
              {s}
            </li>
          ))}
        </ol>
      )}

      {loading ? <div className="p-6"><Skeleton className="h-40" /></div>
        : !latest ? (
          <EmptyState icon="scale" title="No hearings yet" body="Hearings convene automatically when the score crosses a threshold, or you can call one now." className="py-10 border-t border-line" />
        ) : (
          <>
            <div className="px-5 sm:px-6 py-5 border-t border-line"><VerdictCard h={latest} /></div>
            {older.length > 0 && (
              <div className="bg-subtle">
                <p className="px-5 pt-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">Earlier hearings · {older.length}</p>
                {older.map((h) => <HearingRow key={h.id} h={h} />)}
              </div>
            )}
          </>
        )}
    </Card>
  );
}
