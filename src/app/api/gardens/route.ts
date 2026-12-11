import { NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { DEMO_USER_ID } from '@/lib/demo';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export async function GET() {
  try {
    const garden = await prisma.garden.findFirst({
      where: { userId: DEMO_USER_ID },
      include: {
        beds: true,
        tasks: {
          orderBy: { dueDate: 'asc' },
          take: 100,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    if (!garden) {
      return NextResponse.json({ error: 'Demo garden not found' }, { status: 404 });
    }

    return NextResponse.json({ garden });
  } catch (err) {
    console.error('GET /api/gardens error:', err);
    return NextResponse.json({ error: 'Failed to load garden' }, { status: 500 });
  }
}
