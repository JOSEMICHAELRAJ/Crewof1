"use client";
import { useEffect, useId, useRef, useState } from "react";
import { LEVELS } from "@/lib/ui/levels";
import { cx, shortDate } from "@/lib/ui/format";

export interface TrustPoint { score: number; delta: number | null; reason: string; date: string }

const H = 210;
const PAD = { top: 16, right: 56, bottom: 26, left: 30 };

/**
 * Single-series line chart of trust score over time.
 * One series → no legend; the card title names it. Thresholds are labelled lines.
 * Hover / arrow keys move a crosshair with a tooltip.
 */
export function TrustChart({ points }: { points: TrustPoint[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const gradId = useId().replace(/:/g, "");
  const hasData = points.length >= 2;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasData]);

  if (!hasData) {
    return (
      <div ref={wrap} className="h-[210px] grid place-items-center rounded-xl border border-dashed border-line text-sm text-ink-3">
        The trend appears after the first approval or rejection.
      </div>
    );
  }

  const iw = w - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (i / (points.length - 1)) * iw;
  const y = (v: number) => PAD.top + (1 - v / 100) * ih;

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const last = points.length - 1;
  const active = hover ?? null;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = Math.round(((px - PAD.left) / iw) * (points.length - 1));
    setHover(Math.max(0, Math.min(last, i)));
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") { e.preventDefault(); setHover((h) => Math.min(last, (h ?? -1) + 1)); }
    if (e.key === "ArrowLeft") { e.preventDefault(); setHover((h) => Math.max(0, (h ?? last + 1) - 1)); }
    if (e.key === "Escape") setHover(null);
  }

  const tip = active != null ? points[active] : null;
  const tipLeft = active != null ? Math.min(Math.max(x(active), 90), w - 110) : 0;

  return (
    <div ref={wrap} className="relative select-none">
      <svg width={w} height={H} role="img" tabIndex={0}
        aria-label={`Trust score over ${points.length} events, from ${points[0].score} to ${points[last].score}. Use arrow keys to inspect.`}
        onPointerMove={onMove} onPointerLeave={() => setHover(null)} onKeyDown={onKey} onBlur={() => setHover(null)}
        className="block overflow-visible focus-visible:outline-2 focus-visible:outline-accent rounded-lg">
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* recessive grid */}
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + iw} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-ink-3 text-[10.5px] tabular">{v}</text>
          </g>
        ))}

        {/* level thresholds, direct-labelled */}
        {LEVELS.slice(1).map((l) => (
          <g key={l.level}>
            <line x1={PAD.left} x2={PAD.left + iw} y1={y(l.min)} y2={y(l.min)}
              stroke="var(--line-strong)" strokeWidth={1} strokeDasharray="3 4" />
            <text x={PAD.left + iw + 8} y={y(l.min)} dy="0.32em" className="fill-ink-3 text-[10.5px] font-medium">
              {l.short} · {l.min}
            </text>
          </g>
        ))}

        <path d={area} fill={`url(#${gradId})`} />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

        {/* crosshair */}
        {active != null && (
          <g pointerEvents="none">
            <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + ih} stroke="var(--ink-3)" strokeWidth={1} />
            <circle cx={x(active)} cy={y(points[active].score)} r={5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}

        {/* endpoint marker + direct value label */}
        {active == null && (
          <g>
            <circle cx={x(last)} cy={y(points[last].score)} r={5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}

        {/* x axis: first & last date only */}
        <text x={PAD.left} y={H - 6} className="fill-ink-3 text-[10.5px]">{shortDate(points[0].date)}</text>
        <text x={PAD.left + iw} y={H - 6} textAnchor="end" className="fill-ink-3 text-[10.5px]">{shortDate(points[last].date)}</text>
      </svg>

      {tip && (
        <div className="pointer-events-none absolute top-0 -translate-x-1/2 -translate-y-2 rounded-lg bg-sidebar text-sidebar-ink shadow-lg px-3 py-2 text-xs min-w-[150px]"
          style={{ left: tipLeft }}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sidebar-muted">{shortDate(tip.date)}</span>
            <span className="font-semibold tabular text-sm">{tip.score}</span>
          </div>
          <p className="mt-0.5 text-sidebar-ink/90 capitalize">
            {tip.delta != null && (
              <span className={cx("font-semibold tabular mr-1", tip.delta >= 0 ? "text-[#5fd3a0]" : "text-[#ff8f84]")}>
                {tip.delta > 0 ? "+" : ""}{tip.delta}
              </span>
            )}
            {tip.reason}
          </p>
        </div>
      )}
    </div>
  );
}
