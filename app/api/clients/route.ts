import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { scoreToLevel } from "@/lib/trustLadder";
import { STARTING_TRUST_SCORE } from "@/lib/trustConstants";
import {
  badRequest,
  handleRouteError,
  optionalNullableString,
  readJsonBody,
  requireString,
} from "@/lib/validate";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// GET /api/clients — all clients with trust info + outstanding balance
export async function GET() {
  try {
    const clients = await prisma.client.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        invoices: {
          select: {
            id: true,
            amount: true,
            amountPaid: true,
            status: true,
            dueDate: true,
          },
        },
        messages: {
          where: { status: "drafted" },
          select: { id: true },
        },
        _count: {
          select: { messages: true },
        },
      },
    });

    const enriched = clients.map((c) => {
      const outstanding = c.invoices
        .filter((inv) => !["paid", "draft"].includes(inv.status))
        .reduce((sum, inv) => sum + (inv.amount - inv.amountPaid), 0);

      const lastInvoice = c.invoices
        .sort(
          (a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime()
        )
        .at(0);

      return {
        id: c.id,
        name: c.name,
        email: c.email,
        company: c.company,
        trustScore: c.trustScore,
        autonomyLevel: c.autonomyLevel,
        manualOverride: c.manualOverride,
        outstanding,
        pendingDrafts: c.messages.length,
        lastInvoiceStatus: lastInvoice?.status ?? null,
        lastInvoiceDueDate: lastInvoice?.dueDate ?? null,
        createdAt: c.createdAt,
      };
    });

    return NextResponse.json(enriched);
  } catch (err) {
    return handleRouteError(err, "[GET /api/clients]", "Failed to fetch clients");
  }
}

// POST /api/clients — body { name, email, company? }
export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    const name = requireString(body, "name", { maxLength: 200 });
    const email = requireString(body, "email", { maxLength: 320 });
    if (!EMAIL_RE.test(email)) throw badRequest("email must be a valid email address");
    const company = optionalNullableString(body, "company", { maxLength: 200, allowEmpty: true });

    // Get the single demo freelancer
    const freelancer = await prisma.freelancer.findFirst();
    if (!freelancer) {
      return NextResponse.json(
        { error: "No freelancer account found. Run the seed script." },
        { status: 500 }
      );
    }

    const client = await prisma.client.create({
      data: {
        freelancerId: freelancer.id,
        name,
        email,
        company: company ? company : null,
        trustScore: STARTING_TRUST_SCORE,
        autonomyLevel: scoreToLevel(STARTING_TRUST_SCORE),
      },
    });

    return NextResponse.json(client, { status: 201 });
  } catch (err) {
    return handleRouteError(err, "[POST /api/clients]", "Failed to create client");
  }
}
