import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { badRequest, handleRouteError, isOneOf, MESSAGE_STATUSES } from "@/lib/validate";

// GET /api/messages — list messages, optionally filtered by ?status= and/or ?clientId=
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status"); // e.g. "drafted" for inbox
    const clientId = searchParams.get("clientId");

    if (status && !isOneOf(MESSAGE_STATUSES, status)) {
      throw badRequest(`status must be one of: ${MESSAGE_STATUSES.join(", ")}`);
    }

    const messages = await prisma.message.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(clientId ? { clientId } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            trustScore: true,
            autonomyLevel: true,
          },
        },
        invoice: {
          select: {
            id: true,
            amount: true,
            amountPaid: true,
            description: true,
            status: true,
            dueDate: true,
          },
        },
      },
    });

    // Enrich with days overdue for the inbox context display
    const enriched = messages.map((m) => {
      const daysOverdue = m.invoice
        ? Math.max(
            0,
            Math.floor(
              (Date.now() - new Date(m.invoice.dueDate).getTime()) /
                (1000 * 60 * 60 * 24)
            )
          )
        : 0;
      return { ...m, daysOverdue };
    });

    return NextResponse.json(enriched);
  } catch (err) {
    return handleRouteError(err, "[GET /api/messages]", "Failed to fetch messages");
  }
}
