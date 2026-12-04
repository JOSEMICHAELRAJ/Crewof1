import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleRouteError, notFound } from '@/lib/validate';
import { convene } from '@/lib/trustCourt';

// POST /api/clients/:id/trust-hearing — manually convene a court hearing
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const client = await prisma.client.findUnique({ where: { id } });
    if (!client) throw notFound('Client not found');

    const result = await convene(id, 'manual');
    return NextResponse.json(result.hearing);
  } catch (err) {
    return handleRouteError(err, '[POST /api/clients/:id/trust-hearing]', 'Failed to convene hearing');
  }
}
