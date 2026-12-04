import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleRouteError, notFound } from '@/lib/validate';

// GET /api/clients/:id/trust-hearings — list hearings for a client, newest first
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const client = await prisma.client.findUnique({ where: { id } });
    if (!client) throw notFound('Client not found');

    const hearings = await prisma.trustHearing.findMany({
      where: { clientId: id },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(hearings);
  } catch (err) {
    return handleRouteError(err, '[GET /api/clients/:id/trust-hearings]', 'Failed to fetch hearings');
  }
}
