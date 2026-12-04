import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clampScore } from "@/lib/trustLadder";
import {
  badRequest,
  handleRouteError,
  LIMITS,
  notFound,
  optionalBoolean,
  optionalNullableEnum,
  optionalNullableNumber,
  optionalNumber,
  readJsonBody,
  TONES,
} from "@/lib/validate";

// GET /api/clients/:id — full client detail with invoices, messages, trust events
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const client = await prisma.client.findUnique({
      where: { id },
      include: {
        freelancer: {
          select: {
            defaultMaxDiscountPct: true,
            defaultMaxDelayDays: true,
            defaultTone: true,
            escalationKeywords: true,
          },
        },
        invoices: {
          orderBy: { createdAt: "desc" },
        },
        messages: {
          orderBy: { createdAt: "asc" },
          include: {
            invoice: {
              select: { id: true, amount: true, description: true, status: true },
            },
          },
        },
        trustEvents: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            delta: true,
            reason: true,
            createdAt: true,
            messageId: true,
          },
        },
      },
    });

    if (!client) throw notFound("Client not found");

    // Build the trust score series for the chart by walking BACKWARD from the
    // stored score, so the last point always equals client.trustScore (seeded
    // scores and clamping make a forward walk from a fixed start drift).
    const events = client.trustEvents;
    const scoresAfter = new Array<number>(events.length);
    let after = client.trustScore;
    for (let i = events.length - 1; i >= 0; i--) {
      scoresAfter[i] = after;
      after = clampScore(after - events[i].delta);
    }
    const trustSeries = events.map((evt, i) => ({ ...evt, scoreAfter: scoresAfter[i] }));
    const trustSeriesStart = after; // score before the first recorded event

    return NextResponse.json({ ...client, trustSeries, trustSeriesStart });
  } catch (err) {
    return handleRouteError(err, "[GET /api/clients/:id]", "Failed to fetch client");
  }
}

// PATCH /api/clients/:id — update boundary overrides or manual autonomy level.
// body (all optional): { maxDiscountPctOverride: 0–100 | null, maxDelayDaysOverride: 0–365 | null,
//   toneOverride: "friendly"|"firm"|"formal" | null, autonomyLevel: 0|1|2, manualOverride: boolean }
// null clears an override.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await readJsonBody(req);

    const maxDiscountPctOverride = optionalNullableNumber(body, "maxDiscountPctOverride", {
      min: 0,
      max: LIMITS.MAX_DISCOUNT_PCT,
      integer: true,
    });
    const maxDelayDaysOverride = optionalNullableNumber(body, "maxDelayDaysOverride", {
      min: 0,
      max: LIMITS.MAX_DELAY_DAYS,
      integer: true,
    });
    const toneOverride = optionalNullableEnum(body, "toneOverride", TONES);
    const autonomyLevel = optionalNumber(body, "autonomyLevel", { min: 0, max: 2, integer: true });
    const manualOverride = optionalBoolean(body, "manualOverride");

    const data = {
      ...(maxDiscountPctOverride !== undefined && { maxDiscountPctOverride }),
      ...(maxDelayDaysOverride !== undefined && { maxDelayDaysOverride }),
      ...(toneOverride !== undefined && { toneOverride }),
      ...(autonomyLevel !== undefined && { autonomyLevel }),
      ...(manualOverride !== undefined && { manualOverride }),
    };
    if (Object.keys(data).length === 0) throw badRequest("No updatable fields provided");

    const client = await prisma.client.findUnique({ where: { id } });
    if (!client) throw notFound("Client not found");

    const updated = await prisma.client.update({ where: { id }, data });
    return NextResponse.json(updated);
  } catch (err) {
    return handleRouteError(err, "[PATCH /api/clients/:id]", "Failed to update client");
  }
}
