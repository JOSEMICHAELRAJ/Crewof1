import { cx, longDate } from "@/lib/ui/format";
import type { TrustHearing } from "@/lib/ui/types";
import { Icon } from "@/components/ui/Icon";
import { levelMeta } from "@/lib/ui/levels";

const VERDICT: Record<string, { label: string; cls: string; icon: "trending" | "pin" | "alert"; line: string }> = {
  PROMOTE: { label: "Promoted", cls: "bg-good-soft text-good", icon: "trending", line: "Autonomy increased" },
  HOLD: { label: "Held", cls: "bg-warn-soft text-warn", icon: "pin", line: "Level unchanged" },
  DEMOTE: { label: "Demoted", cls: "bg-danger-soft text-danger", icon: "alert", line: "Autonomy reduced" },
};

const TRIGGER: Record<string, string> = {
  manual: "Convened by you",
  score_threshold: "Score crossed a threshold",
};

export function VerdictCard({ h }: { h: TrustHearing }) {
  const v = VERDICT[h.verdict] ?? { label: h.verdict, cls: "bg-sunken text-ink-2", icon: "pin" as const, line: "" };
  const from = levelMeta(h.fromLevel), to = levelMeta(h.toLevel);
  return (
    <article className="animate-fade-up">
      <div className="flex flex-wrap items-center gap-3">
        <span className={cx("inline-flex items-center gap-2 h-9 px-3.5 rounded-xl font-semibold text-sm", v.cls)}>
          <Icon name={v.icon} size={16} /> {v.label}
        </span>
        <div className="flex items-center gap-2 text-sm text-ink-2">
          <span className="font-semibold text-ink">{from.short}</span>
          <Icon name="arrow-right" size={14} className="text-ink-3" />
          <span className="font-semibold text-ink">{to.short}</span>
          <span className="text-ink-3">· {to.label}</span>
        </div>
        <span className="text-xs text-ink-3 ml-auto">{TRIGGER[h.triggerReason] ?? h.triggerReason} · {longDate(h.createdAt)}</span>
      </div>

      <blockquote className="mt-4 font-display text-[22px] leading-snug text-ink border-l-2 border-accent pl-4">
        {h.reasoning}
      </blockquote>

      {h.conditions && (
        <div className="mt-4 flex gap-2.5 rounded-xl bg-subtle border border-line px-4 py-3">
          <Icon name="info" size={16} className="text-ink-3 mt-0.5 shrink-0" />
          <p className="text-[13px] text-ink-2"><span className="font-semibold text-ink">Conditions. </span>{h.conditions}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
        <Argument side="Prosecution" sub="Argues for less autonomy" icon="gavel" text={h.prosecution} cls="border-danger-line" iconCls="bg-danger-soft text-danger" />
        <Argument side="Defense" sub="Argues for more autonomy" icon="shield" text={h.defense} cls="border-line" iconCls="bg-accent-soft text-accent" />
      </div>
    </article>
  );
}

function Argument({ side, sub, icon, text, cls, iconCls }: { side: string; sub: string; icon: "gavel" | "shield"; text: string; cls: string; iconCls: string }) {
  return (
    <section className={cx("rounded-xl border bg-surface p-4", cls)} aria-label={side}>
      <div className="flex items-center gap-2.5 mb-2.5">
        <span className={cx("grid place-items-center size-7 rounded-lg", iconCls)}><Icon name={icon} size={14} /></span>
        <div>
          <p className="text-[13px] font-semibold text-ink leading-tight">{side}</p>
          <p className="text-[11px] text-ink-3">{sub}</p>
        </div>
      </div>
      <p className="text-[13px] text-ink-2 leading-relaxed whitespace-pre-wrap">{text}</p>
    </section>
  );
}

export function HearingRow({ h }: { h: TrustHearing }) {
  const v = VERDICT[h.verdict] ?? { label: h.verdict, cls: "bg-sunken text-ink-2", icon: "pin" as const, line: "" };
  return (
    <details className="group border-t border-line">
      <summary className="flex items-center gap-3 px-5 py-3 cursor-pointer list-none hover:bg-subtle">
        <span className={cx("inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-xs font-semibold", v.cls)}>
          <Icon name={v.icon} size={12} />{v.label}
        </span>
        <span className="text-[13px] text-ink-2 flex-1 truncate">{h.reasoning}</span>
        <span className="text-xs text-ink-3 shrink-0">{longDate(h.createdAt)}</span>
        <Icon name="chevron-down" size={14} className="text-ink-3 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-5 pb-5"><VerdictCard h={h} /></div>
    </details>
  );
}
