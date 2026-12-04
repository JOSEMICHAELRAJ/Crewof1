"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/ui/format";
import { Icon, type IconName } from "./Icon";

type ToastTone = "default" | "success" | "danger" | "celebrate";

interface ToastInput {
  title: string;
  body?: string;
  tone?: ToastTone;
  /** ms before auto-dismiss (default 4000) */
  duration?: number;
  action?: { label: string; onClick: () => void };
  /** called when the toast closes without its action being used */
  onExpire?: () => void;
}

interface ToastItem extends ToastInput { id: number }

const Ctx = createContext<{ push: (t: ToastInput) => number; dismiss: (id: number) => void } | null>(null);

export function useToast() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const ICON: Record<ToastTone, IconName> = { default: "info", success: "check-circle", danger: "alert", celebrate: "sparkles" };
const ICON_CLASS: Record<ToastTone, string> = {
  default: "text-sidebar-muted", success: "text-[#5fd3a0]", danger: "text-[#ff8f84]", celebrate: "text-[#f5c46b]",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const push = useCallback((t: ToastInput) => {
    const id = ++seq.current;
    setItems((xs) => [...xs, { ...t, id }]);
    return id;
  }, []);

  return (
    <Ctx.Provider value={{ push, dismiss }}>
      {children}
      <div aria-live="polite" role="status"
        className="fixed z-50 bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 lg:left-auto lg:right-6 lg:translate-x-0 flex flex-col gap-2 w-[min(92vw,380px)]">
        {items.map((t) => <ToastView key={t.id} t={t} onClose={() => dismiss(t.id)} />)}
      </div>
    </Ctx.Provider>
  );
}

function ToastView({ t, onClose }: { t: ToastItem; onClose: () => void }) {
  const tone = t.tone ?? "default";
  const settled = useRef(false);
  const duration = t.duration ?? 4000;
  const latest = useRef({ t, onClose });
  useEffect(() => { latest.current = { t, onClose }; });

  // Close without using the action: fire onExpire exactly once.
  const close = useCallback(() => {
    if (settled.current) return;
    settled.current = true;
    latest.current.t.onExpire?.();
    latest.current.onClose();
  }, []);

  useEffect(() => {
    const timer = setTimeout(close, duration);
    return () => clearTimeout(timer);
  }, [duration, close]);

  return (
    <div className="animate-toast-in relative overflow-hidden flex items-start gap-3 rounded-xl bg-sidebar text-sidebar-ink shadow-lg px-4 py-3 border border-sidebar-line">
      <Icon name={ICON[tone]} size={18} className={cx("mt-0.5 shrink-0", ICON_CLASS[tone])} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{t.title}</p>
        {t.body && <p className="text-[13px] text-sidebar-muted mt-0.5">{t.body}</p>}
      </div>
      {t.action && (
        <button type="button" onClick={() => { if (settled.current) return; settled.current = true; t.action!.onClick(); onClose(); }}
          className="shrink-0 inline-flex items-center gap-1 text-[13px] font-semibold text-[#5fd3a0] hover:text-white px-2 h-7 rounded-md hover:bg-sidebar-2">
          <Icon name="undo" size={13} /> {t.action.label}
        </button>
      )}
      <button type="button" onClick={close} aria-label="Dismiss notification"
        className="shrink-0 grid place-items-center size-7 rounded-md text-sidebar-muted hover:text-white hover:bg-sidebar-2">
        <Icon name="x" size={14} />
      </button>
      <span aria-hidden="true" className="absolute bottom-0 left-0 h-0.5 bg-[#5fd3a0]/60 origin-left"
        style={{ width: "100%", animation: `toast-progress ${duration}ms linear forwards` }} />
      <style>{`@keyframes toast-progress { from { transform: scaleX(1) } to { transform: scaleX(0) } }`}</style>
    </div>
  );
}
