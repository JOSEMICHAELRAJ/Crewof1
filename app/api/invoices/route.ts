import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  handleRouteError,
  INVOICE_STATUSES,
  notFound,
  optionalEnum,
  readJsonBody,
  requireDate,
  requireNumber,
  requireString,
} from "@/lib/validate";

// GET /api/invoices — list invoices, optionally filtered by clientId
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const clientId = searchParams.get("clientId");

    const invoices = await prisma.invoice.findMany({
      where: clientId ? { clientId } : undefined,
      orderBy: { createdAt: "desc" },
      include: {
        client: { select: { id: true, name: true, autonomyLevel: true } },
      },
    });

    return NextResponse.json(invoices);
  } catch (err) {
    return handleRouteError(err, "[GET /api/invoices]", "Failed to fetch invoices");
  }
}

// POST /api/invoices — body { clientId, amount > 0, description, dueDate, status? }
export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    const clientId = requireString(body, "clientId");
    const amount = requireNumber(body, "amount", { gt: 0, max: 1_000_000_000 });
    const description = requireString(body, "description", { maxLength: 500 });
    const dueDate = requireDate(body, "dueDate");
    const status = optionalEnum(body, "status", INVOICE_STATUSES) ?? "draft";

    const client = await prisma.client.findUnique({ where: { id: clientId } });
    if (!client) throw notFound("Client not found");

    const isPaid = status === "paid";
    const invoice = await prisma.invoice.create({
      data: {
        clientId,
        amount,
        description,
        dueDate,
        status,
        // Keep paid invoices internally consistent
        ...(isPaid ? { amountPaid: amount, paidAt: new Date() } : {}),
      },
    });

    return NextResponse.json(invoice, { status: 201 });
  } catch (err) {
    return handleRouteError(err, "[POST /api/invoices]", "Failed to create invoice");
  }
}
