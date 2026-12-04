import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  badRequest,
  handleRouteError,
  LIMITS,
  notFound,
  optionalEnum,
  optionalNumber,
  optionalString,
  readJsonBody,
  TONES,
} from "@/lib/validate";

export async function GET() {
  try {
    const freelancer = await prisma.freelancer.findFirst();
    if (!freelancer) throw notFound("No freelancer found");
    return NextResponse.json(freelancer);
  } catch (err) {
    return handleRouteError(err, "[GET /api/settings]", "Failed to fetch settings");
  }
}

// PATCH /api/settings — body (all optional): { name, email, defaultMaxDiscountPct: 0–100,
//   defaultMaxDelayDays: 0–365, defaultTone, escalationKeywords: "a,b" | string[] }
export async function PATCH(req: NextRequest) {
  try {
    const body = await readJsonBody(req);

    const name = optionalString(body, "name", { maxLength: 200 });
    const email = optionalString(body, "email", { maxLength: 320 });
    const defaultMaxDiscountPct = optionalNumber(body, "defaultMaxDiscountPct", {
      min: 0,
      max: LIMITS.MAX_DISCOUNT_PCT,
      integer: true,
    });
    const defaultMaxDelayDays = optionalNumber(body, "defaultMaxDelayDays", {
      min: 0,
      max: LIMITS.MAX_DELAY_DAYS,
      integer: true,
    });
    const defaultTone = optionalEnum(body, "defaultTone", TONES);
    const escalationKeywords = parseKeywordsField(body.escalationKeywords);

    const data = {
      ...(name !== undefined && { name }),
      ...(email !== undefined && { email }),
      ...(defaultMaxDiscountPct !== undefined && { defaultMaxDiscountPct }),
      ...(defaultMaxDelayDays !== undefined && { defaultMaxDelayDays }),
      ...(defaultTone !== undefined && { defaultTone }),
      ...(escalationKeywords !== undefined && { escalationKeywords }),
    };
    if (Object.keys(data).length === 0) throw badRequest("No updatable fields provided");

    const freelancer = await prisma.freelancer.findFirst();
    if (!freelancer) throw notFound("No freelancer found");

    const updated = await prisma.freelancer.update({ where: { id: freelancer.id }, data });
    return NextResponse.json(updated);
  } catch (err) {
    return handleRouteError(err, "[PATCH /api/settings]", "Failed to update settings");
  }
}

/** Accepts "a, b" or ["a","b"]; normalises to a lowercase, de-duplicated comma list. */
function parseKeywordsField(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  let parts: unknown[];
  if (typeof raw === "string") parts = raw.split(",");
  else if (Array.isArray(raw)) parts = raw;
  else throw badRequest("escalationKeywords must be a comma-separated string or an array of strings");

  if (parts.some((p) => typeof p !== "string")) throw badRequest("escalationKeywords must contain only strings");
  const keywords = [...new Set((parts as string[]).map((k) => k.trim().toLowerCase()).filter(Boolean))];
  // Escalation is the core safety net; don't allow switching it off entirely.
  if (keywords.length === 0) throw badRequest("escalationKeywords must contain at least one keyword");
  if (keywords.some((k) => k.length > 50)) throw badRequest("each escalation keyword must be at most 50 characters");
  return keywords.join(",");
}
