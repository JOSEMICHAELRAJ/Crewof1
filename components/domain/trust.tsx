import { LEVELS, levelMeta, pointsToNext, type Level } from "@/lib/ui/levels";
import { cx } from "@/lib/ui/format";
import { Icon } from "@/components/ui/Icon";
import type { BadgeTone } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/primitives";

/* ── Level badge: coloured dot + text label (never colour alone) ─────────── */

export function LevelBadge({ level, size = "sm", compact, pinned }: { level: number; size?: "sm" | "md"; compact?: boolean; pinned?: boolean }) {
  const m = levelMeta(level);
  return (
    <span className={cx(
      "inline-flex items-center gap-1.5 rounded-full font-medium text-ink-2 whitespace-nowrap",
      size === "sm" ? "h-6 px-2 text-xs" : "h-7 px-2.5 text-[13px]", m.soft,
    )}>
      <span className={cx("size-1.5 rounded-full", m.dot)} aria-hidden="true" />
      <span className="font-semibold text-ink">{m.short}</span>
      {!compact && <span>{m.label}</span>}
      {pinned && <Icon name="pin" size={11} className="text-ink-3" aria-label="pinned" />}
    </span>
  );
}

/* ── Trust meter: one continuous track with threshold ticks at 40 and 75 ── */

export function TrustMeter({ score, level, showLabels, className }: { score: number; level: number; showLabels?: boolean; className?: string }) {
  const m = levelMeta(level);
  const pct = Math.max(0, Math.min(100, score));
  return (
    <div className={className}>
      <div className="relative h-2 rounded-full bg-sunken overflow-hidden"
        role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label={`Trust score ${score} of 100`}>
        <div className={cx("absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out", m.bar)} style={{ width: `${pct}%` }} />
        {LEVELS.slice(1).map((l) => (
          <span key={l.level} aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-surface" style={{ left: `${l.min}%` }} />
        ))}
      </div>
      {showLabels && (
        <div className="relative h-4 mt-1 text-[10.5px] text-ink-3 tabular" aria-hidden="true">
          <span className="absolute left-0">0</span>
          {LEVELS.slice(1).map((l) => (
            <span key={l.level} className="absolute -translate-x-1/2" style={{ left: `${l.min}%` }}>{l.min}</span>
          ))}
          <span className="absolute right-0">100</span>
        </div>
      )}
    </div>
  );
}

export function NextLevelHint({ score, className }: { score: number; className?: string }) {
  const n = pointsToNext(score);
  if (!n) return <p className={cx("text-xs text-ink-3", className)}>Top of the ladder</p>;
  return (
    <p className={cx("text-xs text-ink-3", className)}>
      <span className="font-medium text-ink-2 tabular">{n.points} pts</span> to {LEVELS[n.next].short} · {LEVELS[n.next].label}
    </p>
  );
}

/* ── Ladder: three rungs, current one highlighted ───────────────────────── */

export function Ladder({ level, score }: { level: number; score: number }) {
  return (
    <ol className="flex flex-col gap-2">
      {[...LEVELS].reverse().map((l) => {
        const current = l.level === level;
        const reached = score >= l.min;
        return (
          <li key={l.level}
            className={cx(
              "relative flex items-start gap-3 rounded-xl border p-3 transition-colors",
              current ? cx("border-transparent", l.soft) : "border-line",
            )}>
            <span className={cx("grid place-items-center size-7 rounded-lg text-[11px] font-bold shrink-0",
              current ? cx(l.bar, "text-white") : reached ? "bg-sunken text-ink-2" : "bg-sunken text-ink-3")}>
              {l.short}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink flex items-center gap-2">
                {l.label}
                {current && <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-2">Current</span>}
              </p>
              <p className="text-xs text-ink-3 mt-0.5">{l.blurb}</p>
              <p className="text-[11px] text-ink-3 mt-1 tabular">Score {l.min}–{l.max}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ── Invoice status ─────────────────────────────────────────────────────── */

const INVOICE_STATUS: Record<string, { tone: BadgeTone; label: string }> = {
  overdue: { tone: "danger", label: "Overdue" },
  disputed: { tone: "danger", label: "Disputed" },
  partial: { tone: "warn", label: "Partially paid" },
  sent: { tone: "info", label: "Sent" },
  draft: { tone: "neutral", label: "Draft" },
  paid: { tone: "good", label: "Paid" },
};

export function InvoiceStatusBadge({ status }: { status: string | null }) {
  const s = INVOICE_STATUS[status ?? ""] ?? { tone: "neutral" as BadgeTone, label: status ?? "No invoices" };
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}

/* ── Message status (thread) ────────────────────────────────────────────── */

const MESSAGE_STATUS: Record<string, { tone: BadgeTone; label: string }> = {
  drafted: { tone: "warn", label: "Awaiting approval" },
  approved_unedited: { tone: "good", label: "Approved" },
  approved_edited: { tone: "good", label: "Approved with edits" },
  rejected: { tone: "neutral", label: "Rejected" },
  auto_sent: { tone: "accent", label: "Auto-sent" },
  escalated: { tone: "danger", label: "Escalated" },
  resolved: { tone: "neutral", label: "Resolved" },
  received: { tone: "info", label: "Received" },
};

export function MessageStatusBadge({ status }: { status: string }) {
  const s = MESSAGE_STATUS[status] ?? { tone: "neutral" as BadgeTone, label: status.replace(/_/g, " ") };
  return <Badge tone={s.tone} dot>{s.label}</Badge>;
}

/* ── Situation tag ──────────────────────────────────────────────────────── */

export function SituationBadge({ type }: { type?: string | null }) {
  if (!type) return null;
  const tone: BadgeTone = type === "dispute" ? "danger" : type === "negotiation" ? "warn" : "neutral";
  return <Badge tone={tone} icon={type === "dispute" ? "alert" : type === "negotiation" ? "scale" : "clock"}>{type[0].toUpperCase() + type.slice(1)}</Badge>;
}

export type { Level };
