// Formatting helpers shared across the UI.

const CURRENCY = process.env.NEXT_PUBLIC_CURRENCY ?? "USD";

const moneyFmt = new Intl.NumberFormat(undefined, { style: "currency", currency: CURRENCY, maximumFractionDigits: 0 });
const moneyFmtCompact = new Intl.NumberFormat(undefined, {
  style: "currency", currency: CURRENCY, notation: "compact", maximumFractionDigits: 1,
});

export const money = (n: number) => moneyFmt.format(n);
export const moneyCompact = (n: number) => (Math.abs(n) >= 10000 ? moneyFmtCompact.format(n) : moneyFmt.format(n));

const DAY = 86_400_000;

export function daysSince(iso: string | Date): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
}

export function shortDate(iso: string | Date): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function longDate(iso: string | Date): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
export function relative(iso: string | Date): string {
  const diff = new Date(iso).getTime() - Date.now();
  const abs = Math.abs(diff);
  if (abs < 60_000) return "just now";
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < DAY) return rtf.format(Math.round(diff / 3_600_000), "hour");
  if (abs < 30 * DAY) return rtf.format(Math.round(diff / DAY), "day");
  return longDate(iso);
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

export function plural(n: number, word: string, pluralWord = `${word}s`) {
  return `${n} ${n === 1 ? word : pluralWord}`;
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
