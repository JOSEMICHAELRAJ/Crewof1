"use client";
import { useEffect, useMemo, useState } from "react";
import { api, useApi } from "@/lib/ui/api";
import { cx } from "@/lib/ui/format";
import type { Settings } from "@/lib/ui/types";
import type { TonePreference } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { Button, Card, CardHeader, ErrorState, Input, Page, PageHeader, Skeleton } from "@/components/ui/primitives";

interface Form { discount: number; delay: number; keywords: string[]; tone: TonePreference }

const TONES: { value: TonePreference; label: string; desc: string; sample: string }[] = [
  { value: "friendly", label: "Friendly", desc: "Warm and casual", sample: "Hi Riya! Just a gentle nudge on the March invoice. No rush, just wanted it on your radar 🙂" },
  { value: "firm", label: "Firm", desc: "Direct and businesslike", sample: "Hi Riya, the March invoice is now 12 days overdue. Please confirm a payment date this week." },
  { value: "formal", label: "Formal", desc: "Polished and precise", sample: "Dear Ms. Sharma, this is a reminder that invoice #1042 remains outstanding as of today." },
];

const toForm = (s: Settings): Form => ({
  discount: s.defaultMaxDiscountPct,
  delay: s.defaultMaxDelayDays,
  keywords: s.escalationKeywords.split(",").map((k) => k.trim()).filter(Boolean),
  tone: s.defaultTone,
});

export default function SettingsPage() {
  const settings = useApi<Settings>("/api/settings");
  const toast = useToast();
  const initial = useMemo(() => (settings.data ? toForm(settings.data) : null), [settings.data]);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [kw, setKw] = useState("");

  // Load the fetched settings into the editable form.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (initial) setForm(initial); }, [initial]);

  const dirty = !!form && !!initial && JSON.stringify(form) !== JSON.stringify(initial);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  if (settings.error) return <Page width="medium"><ErrorState error={settings.error} onRetry={settings.reload} /></Page>;
  if (!form) {
    return (
      <Page width="medium">
        <Skeleton className="h-12 w-60 mb-8" />
        <div className="flex flex-col gap-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}</div>
      </Page>
    );
  }

  const f = form;
  function addKeyword(raw: string) {
    const words = raw.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean);
    if (!words.length) return;
    setForm({ ...f, keywords: Array.from(new Set([...f.keywords, ...words])) });
    setKw("");
  }

  async function save() {
    setSaving(true);
    try {
      await api("/api/settings", {
        method: "PATCH",
        json: { defaultMaxDiscountPct: f.discount, defaultMaxDelayDays: f.delay, escalationKeywords: f.keywords.join(","), defaultTone: f.tone },
      });
      await settings.reload();
      toast.push({ tone: "success", title: "Settings saved", body: "New defaults apply to every client without an override." });
    } catch (e) {
      toast.push({ tone: "danger", title: "Couldn't save settings", body: (e as Error).message });
    } finally { setSaving(false); }
  }

  return (
    <Page width="medium">
      <PageHeader eyebrow="Settings" title="Agent boundaries"
        subtitle="The defaults the agent negotiates within. You can override any of them per client." />

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader icon="scale" title="Negotiation limits" subtitle="Anything beyond these goes to you instead of being agreed." />
          <div className="px-5 pb-6 grid md:grid-cols-2 gap-6">
            <Slider id="discount" label="Maximum discount" value={f.discount} min={0} max={50} step={5} unit="%"
              hint={`The agent can agree to up to ${f.discount}% off. More than that escalates.`}
              onChange={(v) => setForm({ ...f, discount: v })} />
            <Slider id="delay" label="Maximum payment delay" value={f.delay} min={0} max={60} step={1} unit=" days" marks={[0, 7, 14, 30, 45, 60]}
              hint={`The agent can extend a due date by up to ${f.delay} days.`}
              onChange={(v) => setForm({ ...f, delay: v })} />
          </div>
        </Card>

        <Card>
          <CardHeader icon="alert" title="Escalation triggers"
            subtitle="If a client message contains any of these, the agent stops and hands it to you, at every trust level." />
          <div className="px-5 pb-5">
            <div className="flex flex-wrap gap-1.5 mb-3" aria-live="polite">
              {f.keywords.length === 0 && <p className="text-[13px] text-warn flex items-center gap-1.5"><Icon name="alert" size={13} />No triggers. Nothing will escalate automatically.</p>}
              {f.keywords.map((k) => (
                <span key={k} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1 rounded-full bg-danger-soft text-[13px] text-ink font-mono">
                  {k}
                  <button type="button" aria-label={`Remove ${k}`} onClick={() => setForm({ ...f, keywords: f.keywords.filter((x) => x !== k) })}
                    className="grid place-items-center size-5 rounded-full text-ink-3 hover:text-ink hover:bg-surface">
                    <Icon name="x" size={12} />
                  </button>
                </span>
              ))}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addKeyword(kw); }}>
              <label htmlFor="kw" className="sr-only">Add trigger word</label>
              <Input id="kw" value={kw} onChange={(e) => setKw(e.target.value)} placeholder="Add a word, e.g. chargeback"
                onKeyDown={(e) => {
                  if (e.key === ",") { e.preventDefault(); addKeyword(kw); }
                  if (e.key === "Backspace" && !kw && f.keywords.length) setForm({ ...f, keywords: f.keywords.slice(0, -1) });
                }} className="flex-1" />
              <Button type="submit" variant="secondary" icon="plus" disabled={!kw.trim()}>Add</Button>
            </form>
          </div>
        </Card>

        <Card>
          <CardHeader icon="message" title="Default tone" subtitle="How the agent sounds when it writes for you." />
          <div role="radiogroup" aria-label="Default tone" className="px-5 pb-5 grid md:grid-cols-3 gap-3">
            {TONES.map((t) => {
              const active = f.tone === t.value;
              return (
                <button key={t.value} type="button" role="radio" aria-checked={active} onClick={() => setForm({ ...f, tone: t.value })}
                  className={cx("text-left rounded-xl border p-4 transition-all",
                    active ? "border-accent ring-3 ring-accent/15 bg-accent-soft/50" : "border-line hover:border-line-strong bg-surface")}>
                  <span className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-ink">{t.label}</span>
                    <span className={cx("grid place-items-center size-5 rounded-full border-2", active ? "border-accent bg-accent text-on-accent" : "border-line-strong")}>
                      {active && <Icon name="check" size={11} />}
                    </span>
                  </span>
                  <span className="block text-xs text-ink-3 mt-0.5">{t.desc}</span>
                  <span className="block mt-3 rounded-lg rounded-tr-sm bg-surface border border-line px-3 py-2 text-[12.5px] leading-relaxed text-ink-2">{t.sample}</span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* sticky save bar */}
      <div className={cx("fixed z-20 left-0 right-0 lg:left-[248px] bottom-16 lg:bottom-0 transition-all duration-300",
        dirty ? "translate-y-0 opacity-100" : "translate-y-full opacity-0 pointer-events-none")} aria-hidden={!dirty}>
        <div className="mx-auto max-w-4xl px-5 sm:px-8 pb-4">
          <div className="flex items-center gap-3 rounded-2xl bg-sidebar text-sidebar-ink shadow-lg px-4 py-3 border border-sidebar-line">
            <Icon name="info" size={16} className="text-sidebar-muted" />
            <p className="text-sm flex-1">You have unsaved changes</p>
            <button type="button" onClick={() => initial && setForm(initial)} tabIndex={dirty ? 0 : -1}
              className="h-8 px-3 rounded-lg text-[13px] text-sidebar-muted hover:text-white hover:bg-sidebar-2">Discard</button>
            <button type="button" onClick={save} disabled={saving} tabIndex={dirty ? 0 : -1}
              className="h-8 px-4 rounded-lg text-[13px] font-semibold bg-[#2fa673] text-[#06140e] hover:bg-[#3cbb85] disabled:opacity-60">
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
    </Page>
  );
}

function Slider({ id, label, value, min, max, step, unit, hint, marks, onChange }: {
  id: string; label: string; value: number; min: number; max: number; step: number; unit: string; hint: string; marks?: number[]; onChange: (v: number) => void;
}) {
  const ticks = marks ?? Array.from({ length: Math.floor((max - min) / (step * 2)) + 1 }, (_, i) => min + i * step * 2).filter((v) => v <= max);
  return (
    <div>
      <div className="flex items-baseline justify-between mb-3">
        <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>
        <span className="text-2xl font-semibold tabular text-ink">{value}<span className="text-sm text-ink-3 font-normal">{unit}</span></span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        aria-describedby={`${id}-hint`} className="w-full" />
      <div className="relative h-4 mt-1 text-[10.5px] text-ink-3 tabular" aria-hidden="true">
        {ticks.map((t) => (
          <button key={t} type="button" tabIndex={-1} onClick={() => onChange(t)}
            className="absolute -translate-x-1/2 hover:text-ink first:translate-x-0 last:-translate-x-full"
            style={{ left: `${((t - min) / (max - min)) * 100}%` }}>{t}</button>
        ))}
      </div>
      <p id={`${id}-hint`} className="text-xs text-ink-3 mt-2">{hint}</p>
    </div>
  );
}
