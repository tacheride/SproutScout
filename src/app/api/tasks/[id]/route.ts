// app/api/tasks/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { badRequest, DEMO_USER_ID, parseDate } from '@/lib/demo';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    const existing = await prisma.task.findFirst({
      where: { id, garden: { userId: DEMO_USER_ID } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const nextCompleted =
      typeof body.completed === 'boolean'
        ? body.completed
        : existing.completedAt === null;

    let dueDate: Date | undefined;
    if (body.dueDate !== undefined) {
      dueDate = parseDate(body.dueDate) ?? undefined;
      if (!dueDate) return badRequest('dueDate must be a valid ISO date');
    }

    let title: string | undefined;
    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || body.title.trim().length === 0) {
        return badRequest('title must be a non-empty string');
      }
      title = body.title.trim();
    }

    const updated = await prisma.task.update({
      where: { id },
      data: {
        completedAt: nextCompleted ? new Date() : null,
        ...(dueDate ? { dueDate } : {}),
        ...(title ? { title } : {}),
      },
    });

    return NextResponse.json({ task: updated });
  } catch (err) {
    console.error('PATCH /api/tasks/[id] error:', err);
    return NextResponse.json({ error: 'Failed to update task' }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const existing = await prisma.task.findFirst({
      where: { id, garden: { userId: DEMO_USER_ID } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }
    await prisma.task.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/tasks/[id] error:', err);
    return NextResponse.json({ error: 'Failed to delete task' }, { status: 500 });
  }
}
