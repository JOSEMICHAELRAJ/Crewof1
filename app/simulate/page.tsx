"use client";
import { useEffect, useMemo, useState } from "react";
import { api, notifyInboxChanged, useApi } from "@/lib/ui/api";
import { cx, money } from "@/lib/ui/format";
import { levelMeta } from "@/lib/ui/levels";
import type { ClientSummary, InvoiceRow, Settings, SimResult } from "@/lib/ui/types";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Button, ButtonLink, Card, CardHeader, EmptyState, ErrorState, Field, Kbd, Page, PageHeader, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { LevelBadge, SituationBadge } from "@/components/domain/trust";

const PRESETS: { label: string; content: string; risky?: boolean }[] = [
  { label: "Routine thanks", content: "Got it, will process soon." },
  { label: "Partial payment", content: "Can I pay half now and half next month?" },
  { label: "Discount ask", content: "Could you do 20% off? We're tight on cash right now." },
  { label: "Delay request", content: "I need 30 more days to process this, is that ok?" },
  { label: "Refund demand", content: "I want a refund, this work was not what we agreed on.", risky: true },
  { label: "Legal threat", content: "If this isn't resolved I'll have to involve a lawyer.", risky: true },
];

const OUTCOME: Record<SimResult["decision"]["action"], { title: string; body: string; icon: IconName; cls: string }> = {
  AUTO_SEND: { title: "Auto-sent", body: "Within this client's trust level and your boundaries, so the agent replied on its own.", icon: "bolt", cls: "bg-good-soft text-good" },
  DRAFT_FOR_APPROVAL: { title: "Drafted for your approval", body: "The reply is waiting in your inbox.", icon: "edit", cls: "bg-warn-soft text-warn" },
  ESCALATE: { title: "Escalated to you", body: "The agent stopped and did not reply. This happens at every trust level.", icon: "alert", cls: "bg-danger-soft text-danger" },
};

export default function SimulatePage() {
  const clients = useApi<ClientSummary[]>("/api/clients");
  const settings = useApi<Settings>("/api/settings");
  const [clientId, setClientId] = useState("");
  const invoices = useApi<InvoiceRow[]>(clientId ? `/api/invoices?clientId=${clientId}` : null);
  const [invoiceId, setInvoiceId] = useState("");
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [run, setRun] = useState<{ result: SimResult; content: string; level: number; matched: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  /* eslint-disable react-hooks/set-state-in-effect -- default the selects once data has loaded */
  useEffect(() => { if (!clientId && clients.data?.length) setClientId(clients.data[0].id); }, [clients.data, clientId]);
  useEffect(() => {
    const list = invoices.data ?? [];
    if (!list.some((i) => i.id === invoiceId)) setInvoiceId(list[0]?.id ?? "");
  }, [invoices.data, invoiceId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const client = clients.data?.find((c) => c.id === clientId);
  const keywords = useMemo(() => (settings.data?.escalationKeywords ?? "").split(",").map((k) => k.trim().toLowerCase()).filter(Boolean), [settings.data]);
  const liveMatches = keywords.filter((k) => content.toLowerCase().includes(k));
  const canSend = !!clientId && !!invoiceId && !!content.trim() && !sending;

  async function send() {
    if (!canSend || !client) return;
    setSending(true); setError(null); setRun(null);
    const text = content.trim();
    try {
      const result = await api<SimResult>("/api/simulate-reply", { method: "POST", json: { clientId, invoiceId, content: text } });
      setRun({ result, content: text, level: client.autonomyLevel, matched: keywords.filter((k) => text.toLowerCase().includes(k)) });
      notifyInboxChanged();
      void clients.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally { setSending(false); }
  }

  if (clients.error) return <Page><ErrorState error={clients.error} onRetry={clients.reload} /></Page>;

  return (
    <Page>
      <PageHeader eyebrow="Sandbox" title="Simulate a client reply"
        subtitle="Pretend to be the client and watch Collect decide in real time: reply on its own, draft for you, or escalate. Runs are saved like real messages." />

      {clients.data && clients.data.length === 0 ? (
        <Card><EmptyState icon="users" title="Add a client first" body="The sandbox needs a client with at least one invoice."
          action={<ButtonLink href="/clients/new" icon="plus">Add client</ButtonLink>} /></Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4 items-start">
          {/* composer */}
          <Card>
            <CardHeader icon="user" title="You are the client" subtitle="Pick who's writing and what it's about" />
            <div className="px-5 pb-5 flex flex-col gap-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Client">
                  {(p) => clients.loading && !clients.data ? <Skeleton className="h-10" /> : (
                    <Select {...p} value={clientId} onChange={(e) => setClientId(e.target.value)}>
                      {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name} · {levelMeta(c.autonomyLevel).short}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label="Invoice" error={invoices.data && invoices.data.length === 0 ? "This client has no invoices" : null}>
                  {(p) => (
                    <Select {...p} value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} disabled={!invoices.data?.length}>
                      {(invoices.data ?? []).map((i) => <option key={i.id} value={i.id}>{money(i.amount)} · {i.description}</option>)}
                    </Select>
                  )}
                </Field>
              </div>

              {client && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-subtle border border-line px-3 py-2.5 text-[13px]">
                  <LevelBadge level={client.autonomyLevel} />
                  <span className="text-ink-3 tabular">Trust {client.trustScore}</span>
                  <span className="text-ink-3">·</span>
                  <span className="text-ink-2">{levelMeta(client.autonomyLevel).blurb}</span>
                </div>
              )}

              <div>
                <p className="text-[13px] font-medium text-ink mb-2">Try a scenario</p>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <button key={p.label} type="button" onClick={() => setContent(p.content)} aria-pressed={content === p.content}
                      className={cx("inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[13px] transition-colors",
                        content === p.content ? "bg-ink text-canvas border-ink" : "bg-surface border-line text-ink-2 hover:border-line-strong hover:text-ink")}>
                      {p.risky && <Icon name="alert" size={12} className={content === p.content ? "" : "text-danger"} />}
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <Field label="Client's message"
                hint={liveMatches.length ? <span className="text-danger inline-flex items-center gap-1"><Icon name="alert" size={12} />Contains escalation trigger: {liveMatches.map((m) => `"${m}"`).join(", ")}</span> : "Write anything a client might say."}>
                {(p) => (
                  <Textarea {...p} rows={4} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Type what the client says…"
                    onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } }} />
                )}
              </Field>

              <Button size="lg" icon="send" loading={sending} disabled={!canSend} onClick={send}>
                {sending ? "Agent is thinking…" : "Send to agent"}
                {!sending && <Kbd className="ml-1 bg-white/15 border-white/20 text-on-accent/90 shadow-none">⌘↵</Kbd>}
              </Button>
              {error && <p role="alert" className="flex items-center gap-2 text-sm rounded-lg px-3 py-2.5 bg-danger-soft text-ink"><Icon name="alert" size={15} className="text-danger" />{error}</p>}
            </div>
          </Card>

          {/* trace */}
          <Card className="lg:sticky lg:top-6">
            <CardHeader icon="sparkles" title="Decision trace" subtitle="Each check the agent runs, in order" />
            <div className="px-5 pb-5">
              {!run && !sending ? (
                <div className="rounded-xl border border-dashed border-line py-12 px-6 text-center">
                  <p className="font-display text-2xl text-ink">Waiting for a message</p>
                  <p className="text-sm text-ink-3 mt-1.5">Pick a scenario or write your own, then send it to the agent.</p>
                </div>
              ) : (
                <Trace sending={sending} run={run} />
              )}
            </div>
          </Card>
        </div>
      )}
    </Page>
  );
}

function Trace({ sending, run }: { sending: boolean; run: { result: SimResult; content: string; level: number; matched: string[] } | null }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- restart the trace animation for each run */
    if (!run) { setShown(0); return; }
    setShown(1);
    /* eslint-enable react-hooks/set-state-in-effect */
    const t = setInterval(() => setShown((s) => (s >= 5 ? s : s + 1)), 380);
    return () => clearInterval(t);
  }, [run]);

  if (sending || !run) {
    return (
      <ol className="flex flex-col">
        {["Message received", "Classifying the situation", "Checking escalation triggers", "Checking trust level", "Deciding"].map((s, i) => (
          <Step key={s} n={i + 1} title={s} state={i === 0 ? "done" : i === 1 ? "active" : "pending"} last={i === 4} />
        ))}
      </ol>
    );
  }

  const { result, matched, level } = run;
  const action = result.decision.action;
  const o = OUTCOME[action];
  const lm = levelMeta(level);
  const escalated = action === "ESCALATE";

  return (
    <ol className="flex flex-col">
      <Step n={1} title="Message received" state={shown >= 1 ? "done" : "pending"}>
        <div className="rounded-2xl rounded-tl-md bg-info-soft px-4 py-3 text-sm text-ink">{result.clientMessage.content}</div>
      </Step>
      <Step n={2} title="Situation classified" state={shown >= 2 ? "done" : "pending"}>
        <div className="flex items-center gap-2"><SituationBadge type={result.situationType} />
          <span className="text-[13px] text-ink-3">{result.situationType === "routine" ? "No negotiation needed." : result.situationType === "negotiation" ? "The client is asking for terms." : "The client is contesting the invoice."}</span>
        </div>
      </Step>
      <Step n={3} title="Escalation triggers" state={shown >= 3 ? (matched.length || escalated ? "warn" : "done") : "pending"}>
        {matched.length ? (
          <p className="text-[13px] text-ink-2">Matched {matched.map((m) => <code key={m} className="mx-0.5 px-1.5 py-0.5 rounded bg-danger-soft text-ink font-mono text-xs">{m}</code>)}, so it goes straight to you.</p>
        ) : escalated ? (
          <p className="text-[13px] text-ink-2">{result.decision.reason ?? "Outside the agent's boundaries."}</p>
        ) : <p className="text-[13px] text-ink-3">No trigger words. Safe for the agent to continue.</p>}
      </Step>
      <Step n={4} title="Trust level" state={shown >= 4 ? (escalated ? "skipped" : "done") : "pending"}>
        <div className="flex flex-wrap items-center gap-2">
          <LevelBadge level={level} />
          <span className="text-[13px] text-ink-3">{escalated ? "Bypassed. Escalation overrides every level." : lm.blurb}</span>
        </div>
      </Step>
      <Step n={5} title="Outcome" state={shown >= 5 ? (escalated ? "warn" : "done") : "pending"} last>
        {shown >= 5 && (
          <div className="animate-fade-up flex flex-col gap-3">
            <div className={cx("flex items-start gap-3 rounded-xl px-4 py-3", o.cls.split(" ")[0])}>
              <Icon name={o.icon} size={18} className={cx("mt-0.5 shrink-0", o.cls.split(" ")[1])} />
              <div><p className="text-sm font-semibold text-ink">{o.title}</p><p className="text-[13px] text-ink-2">{o.body}</p></div>
            </div>
            <div>
              <p className="text-xs text-ink-3 mb-1.5 flex items-center gap-1.5"><Icon name="bot" size={12} />{escalated ? "Note to you" : "Agent's reply"}</p>
              <div className={cx("rounded-2xl rounded-tr-md px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap",
                escalated ? "bg-danger-soft border border-danger-line text-ink" : "bg-accent-soft text-ink")}>{result.agentMessage.content}</div>
            </div>
            {action !== "AUTO_SEND" && <ButtonLink href="/inbox" variant="secondary" size="sm" iconRight="arrow-right" className="self-start">Open in inbox</ButtonLink>}
          </div>
        )}
      </Step>
    </ol>
  );
}

function Step({ n, title, state, last, children }: { n: number; title: string; state: "done" | "active" | "pending" | "warn" | "skipped"; last?: boolean; children?: React.ReactNode }) {
  const dot = {
    done: "bg-accent text-on-accent", active: "bg-surface border-2 border-accent text-accent",
    pending: "bg-sunken text-ink-3", warn: "bg-danger text-white", skipped: "bg-sunken text-ink-3 line-through",
  }[state];
  return (
    <li className="relative flex gap-3.5 pb-5">
      {!last && <span aria-hidden="true" className={cx("absolute left-[13px] top-8 bottom-1 w-px", state === "pending" ? "bg-line" : "bg-line-strong")} />}
      <span className={cx("relative grid place-items-center size-7 rounded-full text-xs font-semibold shrink-0 transition-colors", dot)}>
        {state === "done" ? <Icon name="check" size={14} /> : state === "warn" ? <Icon name="alert" size={13} /> : state === "active" ? <span className="size-3 rounded-full border-2 border-accent border-t-transparent animate-spin" /> : n}
      </span>
      <div className={cx("flex-1 min-w-0 pt-0.5 transition-opacity", state === "pending" && "opacity-50")}>
        <p className="text-[13.5px] font-semibold text-ink">{title}
          <span className="sr-only">{state === "done" ? " (passed)" : state === "warn" ? " (flagged)" : state === "skipped" ? " (bypassed)" : state === "active" ? " (in progress)" : " (pending)"}</span>
        </p>
        {state !== "pending" && children && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}
