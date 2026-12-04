"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, INBOX_CHANGED } from "@/lib/ui/api";
import { cx } from "@/lib/ui/format";
import type { Summary } from "@/lib/ui/types";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ToastProvider } from "@/components/ui/Toast";

interface NavItem { href: string; label: string; icon: IconName; badge?: "inbox" }

const PRIMARY: NavItem[] = [
  { href: "/", label: "Overview", icon: "home" },
  { href: "/inbox", label: "Inbox", icon: "inbox", badge: "inbox" },
];
const SECONDARY: NavItem[] = [
  { href: "/simulate", label: "Sandbox", icon: "flask" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" || pathname.startsWith("/clients") : pathname.startsWith(href);

interface Counts { drafted: number; escalated: number; clients: number | null }

/** Inbox counts: /api/summary if present, otherwise count message lists. */
function useInboxCounts(pathname: string): Counts {
  const [counts, setCounts] = useState<Counts>({ drafted: 0, escalated: 0, clients: null });

  const load = useCallback(async () => {
    try {
      const s = await api<Summary>("/api/summary");
      setCounts({ drafted: s.draftedCount, escalated: s.escalatedCount, clients: s.clientCount });
    } catch {
      try {
        const [d, e] = await Promise.all([
          api<unknown[]>("/api/messages?status=drafted"),
          api<unknown[]>("/api/messages?status=escalated"),
        ]);
        setCounts((c) => ({ ...c, drafted: d.length, escalated: e.length }));
      } catch { /* keep last known */ }
    }
  }, []);

  // Refresh the badge counts on navigation (setState happens after the awaited fetch).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load, pathname]);
  useEffect(() => {
    const h = () => void load();
    window.addEventListener(INBOX_CHANGED, h);
    window.addEventListener("focus", h);
    return () => { window.removeEventListener(INBOX_CHANGED, h); window.removeEventListener("focus", h); };
  }, [load]);

  return counts;
}

function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 group" aria-label="Collect — overview">
      <span className="relative grid place-items-center size-8 rounded-[10px] bg-linear-to-br from-[#2fa673] to-[#0b5640] shadow-[inset_0_1px_0_rgb(255_255_255/0.25)]">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M17.5 7.2A7 7 0 1 0 17.5 16.8" stroke="white" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="17.6" cy="12" r="1.9" fill="white" />
        </svg>
      </span>
      {!compact && <span className="font-display text-[22px] leading-none tracking-tight">Collect</span>}
    </Link>
  );
}

function SideLink({ item, active, count, urgent }: { item: NavItem; active: boolean; count?: number; urgent?: boolean }) {
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined}
      className={cx(
        "group relative flex items-center gap-3 h-9 px-3 rounded-lg text-[13.5px] transition-colors",
        active ? "bg-sidebar-2 text-sidebar-ink font-medium" : "text-sidebar-muted hover:text-sidebar-ink hover:bg-sidebar-2/60",
      )}>
      {active && <span aria-hidden="true" className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-[#2fa673]" />}
      <Icon name={item.icon} size={17} />
      <span className="flex-1">{item.label}</span>
      {!!count && (
        <span className={cx(
          "min-w-5 h-5 px-1.5 rounded-full grid place-items-center text-[11px] font-semibold tabular",
          urgent ? "bg-[#e5484d] text-white" : "bg-[#2fa673]/20 text-[#7fe0b3]",
        )}>
          {count}
          <span className="sr-only"> items need review</span>
        </span>
      )}
    </Link>
  );
}

function Sidebar({ pathname, counts }: { pathname: string; counts: Counts }) {
  const inboxTotal = counts.drafted + counts.escalated;
  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 w-[248px] flex-col bg-sidebar text-sidebar-ink border-r border-sidebar-line z-30">
      <div className="px-5 pt-5 pb-6"><Logo /></div>

      <div className="px-3">
        <Link href="/clients/new"
          className="flex items-center justify-center gap-2 h-9 rounded-lg bg-[#2fa673] hover:bg-[#3cbb85] text-[#06140e] text-[13.5px] font-semibold transition-colors">
          <Icon name="plus" size={16} /> New client
        </Link>
      </div>

      <nav aria-label="Main" className="flex-1 px-3 mt-6 flex flex-col gap-0.5">
        <p className="px-3 mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-sidebar-muted/70">Workspace</p>
        {PRIMARY.map((it) => (
          <SideLink key={it.href} item={it} active={isActive(pathname, it.href)}
            count={it.badge ? inboxTotal : undefined} urgent={it.badge ? counts.escalated > 0 : false} />
        ))}
        <p className="px-3 mt-6 mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-sidebar-muted/70">Tools</p>
        {SECONDARY.map((it) => <SideLink key={it.href} item={it} active={isActive(pathname, it.href)} />)}
      </nav>

      <div className="m-3 p-3.5 rounded-xl bg-sidebar-2 border border-sidebar-line">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-[#2fa673] animate-pulse-dot" aria-hidden="true" />
          <p className="text-[13px] font-medium">Agent is active</p>
        </div>
        <p className="text-xs text-sidebar-muted mt-1 leading-relaxed">
          {counts.clients != null ? `Watching ${counts.clients} client relationship${counts.clients === 1 ? "" : "s"}. ` : ""}
          {counts.escalated > 0
            ? `${counts.escalated} escalation${counts.escalated === 1 ? "" : "s"} waiting on you.`
            : "Escalations always come to you first."}
        </p>
      </div>
    </aside>
  );
}

function MobileBars({ pathname, counts }: { pathname: string; counts: Counts }) {
  const inboxTotal = counts.drafted + counts.escalated;
  const items: NavItem[] = [...PRIMARY, ...SECONDARY];
  return (
    <>
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between h-14 px-4 bg-sidebar text-sidebar-ink border-b border-sidebar-line">
        <Logo />
        <Link href="/clients/new" aria-label="New client"
          className="grid place-items-center size-9 rounded-lg bg-[#2fa673] text-[#06140e]">
          <Icon name="plus" size={18} />
        </Link>
      </header>
      <nav aria-label="Main" className="lg:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-4 h-16 pb-[env(safe-area-inset-bottom)] bg-surface/95 backdrop-blur border-t border-line">
        {items.map((it) => {
          const active = isActive(pathname, it.href);
          return (
            <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
              className={cx("relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-accent" : "text-ink-3")}>
              <span className="relative">
                <Icon name={it.icon} size={20} />
                {it.badge && inboxTotal > 0 && (
                  <span className={cx("absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full grid place-items-center text-[10px] font-bold text-white",
                    counts.escalated ? "bg-danger" : "bg-warn")}>
                    {inboxTotal}<span className="sr-only"> items need review</span>
                  </span>
                )}
              </span>
              {it.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const counts = useInboxCounts(pathname);
  return (
    <ToastProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-surface focus:shadow-md">
        Skip to content
      </a>
      <Sidebar pathname={pathname} counts={counts} />
      <MobileBars pathname={pathname} counts={counts} />
      <main id="main" className="lg:pl-[248px] min-h-dvh overflow-x-clip">{children}</main>
    </ToastProvider>
  );
}
