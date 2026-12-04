"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

/** fetch + JSON that throws on non-2xx, surfacing the API's `{ error }` message. */
export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  let data: unknown = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export interface Query<T> {
  data: T | undefined;
  error: ApiError | Error | null;
  loading: boolean;
  reload: () => Promise<void>;
}

/** Minimal data hook: loads on mount / when the url changes, keeps stale data while reloading. */
export function useApi<T>(url: string | null): Query<T> {
  const [state, setState] = useState<{ url: string | null; data?: T; error: Error | null }>({ url: null, error: null });
  const [reloading, setReloading] = useState(false);
  const seq = useRef(0);

  const fetchNow = useCallback(async () => {
    if (!url) return;
    const id = ++seq.current;
    try {
      const d = await api<T>(url);
      if (id === seq.current) setState({ url, data: d, error: null });
    } catch (e) {
      if (id === seq.current) setState((s) => ({ url, data: s.url === url ? s.data : undefined, error: e as Error }));
    }
  }, [url]);

  const reload = useCallback(async () => {
    setReloading(true);
    try { await fetchNow(); } finally { setReloading(false); }
  }, [fetchNow]);

  // Fetch when the url changes. State is only set after the awaited request resolves.
  useEffect(() => { void fetchNow(); }, [fetchNow]);

  // `loading` is derived: true until the current url has resolved, or while a manual reload runs.
  const loading = !!url && (state.url !== url || reloading);
  return { data: state.url === url ? state.data : undefined, error: state.url === url ? state.error : null, loading, reload };
}

/** Broadcast that inbox counts may have changed (sidebar badge listens). */
export const INBOX_CHANGED = "collect:inbox-changed";
export function notifyInboxChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(INBOX_CHANGED));
}
