"use client";
import Link from "next/link";
import { forwardRef, useId, type ComponentProps, type ReactNode } from "react";
import { cx, initials } from "@/lib/ui/format";
import { Icon, type IconName } from "./Icon";

/* ── Button ─────────────────────────────────────────────────────────────── */

type Variant = "primary" | "secondary" | "ghost" | "danger" | "danger-ghost";
type Size = "sm" | "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover shadow-sm",
  secondary: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-subtle shadow-sm",
  ghost: "text-ink-2 hover:text-ink hover:bg-sunken",
  danger: "bg-danger text-white hover:opacity-90 shadow-sm",
  "danger-ghost": "text-danger hover:bg-danger-soft",
};
const SIZE: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-9 px-4 text-sm gap-2 rounded-lg",
  lg: "h-11 px-5 text-sm gap-2 rounded-xl",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cx(
    "inline-flex items-center justify-center font-medium whitespace-nowrap transition-colors select-none",
    "disabled:opacity-50 disabled:pointer-events-none",
    VARIANT[variant], SIZE[size], extra,
  );
}

interface BtnOwn { variant?: Variant; size?: Size; icon?: IconName; iconRight?: IconName; loading?: boolean }

export const Button = forwardRef<HTMLButtonElement, BtnOwn & ComponentProps<"button">>(function Button(
  { variant = "primary", size = "md", icon, iconRight, loading, className, children, disabled, type = "button", ...rest }, ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)} {...rest}>
      {loading ? <Spinner /> : icon && <Icon name={icon} size={size === "sm" ? 14 : 16} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === "sm" ? 14 : 16} />}
    </button>
  );
});

export function ButtonLink({ variant = "primary", size = "md", icon, iconRight, className, children, ...rest }:
  BtnOwn & ComponentProps<typeof Link>) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon && <Icon name={icon} size={size === "sm" ? 14 : 16} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === "sm" ? 14 : 16} />}
    </Link>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cx("animate-spin", className)} width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" fill="none" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/* ── Card ───────────────────────────────────────────────────────────────── */

export function Card({ className, children, ...rest }: ComponentProps<"div">) {
  return (
    <div className={cx("rounded-2xl bg-surface border border-line shadow-sm", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, icon, action, className }: {
  title: ReactNode; subtitle?: ReactNode; icon?: IconName; action?: ReactNode; className?: string;
}) {
  return (
    <div className={cx("flex items-start justify-between gap-3 px-5 pt-4 pb-3", className)}>
      <div className="flex items-start gap-2.5 min-w-0">
        {icon && (
          <span className="mt-0.5 grid place-items-center size-7 rounded-lg bg-sunken text-ink-2 shrink-0">
            <Icon name={icon} size={15} />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-ink leading-tight">{title}</h2>
          {subtitle && <p className="text-[13px] text-ink-3 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3", className)}>{children}</p>;
}

/* ── Badge ──────────────────────────────────────────────────────────────── */

type Tone = "neutral" | "accent" | "warn" | "danger" | "info" | "good";
const TONE: Record<Tone, { bg: string; dot: string; icon: string }> = {
  neutral: { bg: "bg-sunken", dot: "bg-ink-3", icon: "text-ink-3" },
  accent: { bg: "bg-accent-soft", dot: "bg-accent", icon: "text-accent" },
  warn: { bg: "bg-warn-soft", dot: "bg-warn", icon: "text-warn" },
  danger: { bg: "bg-danger-soft", dot: "bg-danger", icon: "text-danger" },
  info: { bg: "bg-info-soft", dot: "bg-info", icon: "text-info" },
  good: { bg: "bg-good-soft", dot: "bg-good", icon: "text-good" },
};

export type BadgeTone = Tone;

export function Badge({ tone = "neutral", icon, dot, children, className, size = "sm" }: {
  tone?: Tone; icon?: IconName; dot?: boolean; children: ReactNode; className?: string; size?: "sm" | "md";
}) {
  const t = TONE[tone];
  return (
    <span className={cx(
      "inline-flex items-center gap-1.5 rounded-full font-medium text-ink-2 whitespace-nowrap",
      size === "sm" ? "h-6 px-2 text-xs" : "h-7 px-2.5 text-[13px]",
      t.bg, className,
    )}>
      {dot && <span className={cx("size-1.5 rounded-full", t.dot)} aria-hidden="true" />}
      {icon && <Icon name={icon} size={12} className={t.icon} />}
      {children}
    </span>
  );
}

export function CountPill({ n, tone = "warn", className }: { n: number; tone?: "warn" | "danger" | "accent"; className?: string }) {
  const c = tone === "danger" ? "bg-danger text-white" : tone === "accent" ? "bg-accent text-on-accent" : "bg-warn text-white";
  return (
    <span className={cx("inline-grid place-items-center min-w-5 h-5 px-1.5 rounded-full text-[11px] font-semibold tabular", c, className)}>
      {n}
    </span>
  );
}

/* ── Form fields ────────────────────────────────────────────────────────── */

const fieldBase =
  "w-full rounded-lg bg-surface border border-line text-ink placeholder:text-ink-3 text-sm transition-colors " +
  "hover:border-line-strong focus:outline-none focus:border-accent focus:ring-3 focus:ring-accent/20 " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/20 disabled:opacity-60";

export function Field({ label, hint, error, children, optional, className }: {
  label: string; hint?: ReactNode; error?: string | null; optional?: boolean; className?: string;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
}) {
  const id = useId();
  const descId = hint || error ? `${id}-desc` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="flex items-baseline justify-between text-[13px] font-medium text-ink mb-1.5">
        {label}
        {optional && <span className="text-xs font-normal text-ink-3">Optional</span>}
      </label>
      {children({ id, "aria-describedby": descId, "aria-invalid": error ? true : undefined })}
      {(error || hint) && (
        <p id={descId} className={cx("text-xs mt-1.5", error ? "text-danger" : "text-ink-3")}>
          {error ? <span className="inline-flex items-center gap-1"><Icon name="alert" size={12} />{error}</span> : hint}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, ComponentProps<"input">>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(fieldBase, "h-10 px-3", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<"textarea">>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(fieldBase, "px-3 py-2.5 leading-relaxed resize-none", className)} {...rest} />;
});

export function Select({ className, children, ...rest }: ComponentProps<"select">) {
  return (
    <div className="relative">
      <select className={cx(fieldBase, "h-10 pl-3 pr-9 appearance-none cursor-pointer", className)} {...rest}>{children}</select>
      <Icon name="chevron-down" size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" />
    </div>
  );
}

/* ── Segmented control ──────────────────────────────────────────────────── */

export function Segmented<T extends string | number>({ value, onChange, options, label, size = "md", className }: {
  value: T | null; onChange: (v: T) => void; label: string; size?: "sm" | "md"; className?: string;
  options: { value: T; label: ReactNode; hint?: string }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("inline-flex p-1 rounded-xl bg-sunken border border-line gap-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button key={String(o.value)} type="button" role="radio" aria-checked={active} title={o.hint}
            onClick={() => onChange(o.value)}
            className={cx(
              "flex-1 rounded-lg font-medium whitespace-nowrap transition-all",
              size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
              active ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink",
            )}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ── Misc ───────────────────────────────────────────────────────────────── */

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cx(
      "inline-grid place-items-center min-w-5 h-5 px-1 rounded-md border border-line bg-subtle",
      "font-mono text-[10.5px] font-medium text-ink-3 shadow-[0_1px_0_var(--line)]", className,
    )}>{children}</kbd>
  );
}

const AVATAR_HUES = ["#0f6b50", "#5b6fc4", "#c27a12", "#9b4dca", "#c2410c", "#0e7490", "#be185d"];

export function Avatar({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = AVATAR_HUES[h % AVATAR_HUES.length];
  return (
    <span aria-hidden="true"
      className={cx("inline-grid place-items-center rounded-full font-semibold text-white shrink-0 ring-2 ring-surface", className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${hue}, color-mix(in oklab, ${hue} 70%, black))` }}>
      {initials(name)}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx("rounded-lg bg-sunken animate-pulse", className)} />;
}

export function EmptyState({ icon = "sparkles", title, body, action, className }: {
  icon?: IconName; title: string; body?: ReactNode; action?: ReactNode; className?: string;
}) {
  return (
    <div className={cx("flex flex-col items-center text-center px-6 py-14", className)}>
      <span className="grid place-items-center size-12 rounded-2xl bg-accent-soft text-accent mb-4">
        <Icon name={icon} size={22} />
      </span>
      <p className="font-display text-2xl text-ink">{title}</p>
      {body && <p className="text-sm text-ink-3 mt-1.5 max-w-sm">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: Error | string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cx("flex flex-col items-center text-center px-6 py-12 rounded-2xl border border-danger-line bg-danger-soft", className)}>
      <span className="grid place-items-center size-10 rounded-xl bg-surface text-danger mb-3"><Icon name="alert" size={18} /></span>
      <p className="font-semibold text-ink">Something went wrong</p>
      <p className="text-sm text-ink-2 mt-1 max-w-sm">{typeof error === "string" ? error : error.message}</p>
      {onRetry && <Button variant="secondary" size="sm" icon="refresh" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function PageHeader({ eyebrow, title, subtitle, actions, back }: {
  eyebrow?: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { href: string; label: string };
}) {
  return (
    <header className="mb-8 animate-fade-up">
      {back && (
        <Link href={back.href} className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink mb-4 transition-colors">
          <Icon name="arrow-left" size={14} /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && <Eyebrow className="mb-2">{eyebrow}</Eyebrow>}
          <h1 className="font-display text-[34px] sm:text-[40px] leading-[1.05] tracking-[-0.01em] text-ink">{title}</h1>
          {subtitle && <p className="text-[15px] text-ink-2 mt-2 max-w-2xl">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

export function Page({ children, width = "wide" }: { children: ReactNode; width?: "wide" | "medium" | "narrow" }) {
  const max = width === "wide" ? "max-w-6xl" : width === "medium" ? "max-w-4xl" : "max-w-2xl";
  return <div className={cx("mx-auto px-5 sm:px-8 pt-8 pb-28 lg:pb-16", max)}>{children}</div>;
}
