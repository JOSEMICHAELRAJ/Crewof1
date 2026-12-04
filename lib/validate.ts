// Small request-validation + error-response helpers for API routes.
// Every route returns errors as `{ error: string }` with a meaningful status.
import { NextResponse } from "next/server";
import { LlmError } from "./llm";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (message: string) => new HttpError(400, message);
export const notFound = (message: string) => new HttpError(404, message);
export const conflict = (message: string) => new HttpError(409, message);

export function jsonError(status: number, message: string) {
  return NextResponse.json({ error: message }, { status });
}

export type Body = Record<string, unknown>;

/**
 * Parse a JSON object body. Invalid JSON or a non-object body → 400.
 * With `optional: true`, an empty body is treated as `{}`.
 */
export async function readJsonBody(req: Request, opts: { optional?: boolean } = {}): Promise<Body> {
  let text: string;
  try {
    text = await req.text();
  } catch {
    throw badRequest("Could not read request body");
  }
  if (!text.trim()) {
    if (opts.optional) return {};
    throw badRequest("Request body is required");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw badRequest("Request body must be valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw badRequest("Request body must be a JSON object");
  }
  return parsed as Body;
}

/** Map any thrown error to a JSON error response. */
export function handleRouteError(err: unknown, context: string, fallback: string) {
  if (err instanceof HttpError) return jsonError(err.status, err.message);
  if (err instanceof LlmError) {
    console.error(context, err.message);
    return jsonError(err.status, err.message);
  }
  const code = (err as { code?: unknown } | null)?.code;
  if (code === "P2025") return jsonError(404, "Record not found");
  console.error(context, err);
  return jsonError(500, fallback);
}

// ── Field validators (throw HttpError 400) ────────────────────────────────────

interface StringOpts {
  maxLength?: number;
  allowEmpty?: boolean;
}

export function requireString(body: Body, key: string, opts: StringOpts = {}): string {
  const v = body[key];
  if (typeof v !== "string") throw badRequest(`${key} is required and must be a string`);
  return checkString(key, v, opts);
}

export function optionalString(body: Body, key: string, opts: StringOpts = {}): string | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (typeof v !== "string") throw badRequest(`${key} must be a string`);
  return checkString(key, v, opts);
}

/** undefined → not provided, null → clear, string → set. */
export function optionalNullableString(body: Body, key: string, opts: StringOpts = {}): string | null | undefined {
  if (body[key] === null) return null;
  return optionalString(body, key, opts);
}

function checkString(key: string, v: string, opts: StringOpts): string {
  const trimmed = v.trim();
  if (!opts.allowEmpty && !trimmed) throw badRequest(`${key} must not be empty`);
  if (opts.maxLength !== undefined && trimmed.length > opts.maxLength) {
    throw badRequest(`${key} must be at most ${opts.maxLength} characters`);
  }
  return trimmed;
}

interface NumberOpts {
  min?: number;
  max?: number;
  integer?: boolean;
  /** exclusive minimum (e.g. amount > 0) */
  gt?: number;
}

function checkNumber(key: string, raw: unknown, opts: NumberOpts): number {
  // Tolerate plain numeric strings from form inputs ("15"), nothing looser.
  const v = typeof raw === "string" && /^\s*-?\d+(\.\d+)?\s*$/.test(raw) ? Number(raw) : raw;
  if (typeof v !== "number" || !Number.isFinite(v)) throw badRequest(`${key} must be a number`);
  if (opts.integer && !Number.isInteger(v)) throw badRequest(`${key} must be an integer`);
  if (opts.gt !== undefined && !(v > opts.gt)) throw badRequest(`${key} must be greater than ${opts.gt}`);
  if (opts.min !== undefined && v < opts.min) throw badRequest(`${key} must be at least ${opts.min}`);
  if (opts.max !== undefined && v > opts.max) throw badRequest(`${key} must be at most ${opts.max}`);
  return v;
}

export function requireNumber(body: Body, key: string, opts: NumberOpts = {}): number {
  if (body[key] === undefined || body[key] === null) throw badRequest(`${key} is required`);
  return checkNumber(key, body[key], opts);
}

export function optionalNumber(body: Body, key: string, opts: NumberOpts = {}): number | undefined {
  if (body[key] === undefined) return undefined;
  return checkNumber(key, body[key], opts);
}

export function optionalNullableNumber(body: Body, key: string, opts: NumberOpts = {}): number | null | undefined {
  if (body[key] === null) return null;
  return optionalNumber(body, key, opts);
}

export function optionalBoolean(body: Body, key: string): boolean | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (typeof v !== "boolean") throw badRequest(`${key} must be a boolean`);
  return v;
}

export function isOneOf<T extends string>(values: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (values as readonly string[]).includes(v);
}

export function optionalEnum<T extends string>(body: Body, key: string, values: readonly T[]): T | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (!isOneOf(values, v)) throw badRequest(`${key} must be one of: ${values.join(", ")}`);
  return v;
}

export function optionalNullableEnum<T extends string>(body: Body, key: string, values: readonly T[]): T | null | undefined {
  if (body[key] === null) return null;
  return optionalEnum(body, key, values);
}

export function requireDate(body: Body, key: string): Date {
  const v = body[key];
  if (typeof v !== "string" && typeof v !== "number") throw badRequest(`${key} is required and must be an ISO date string`);
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw badRequest(`${key} must be a valid date`);
  return d;
}

// ── Domain enums ──────────────────────────────────────────────────────────────

export const TONES = ["friendly", "firm", "formal"] as const;
export const SITUATION_TYPES = ["routine", "negotiation", "dispute"] as const;
export const INVOICE_STATUSES = ["draft", "sent", "overdue", "partial", "disputed", "paid"] as const;
export const MESSAGE_STATUSES = [
  "drafted",
  "approved_unedited",
  "approved_edited",
  "rejected",
  "auto_sent",
  "escalated",
  "resolved",
  "received",
] as const;

export const LIMITS = {
  MAX_DISCOUNT_PCT: 100,
  MAX_DELAY_DAYS: 365,
  MAX_MESSAGE_LENGTH: 5000,
  MAX_NOTE_LENGTH: 2000,
} as const;
