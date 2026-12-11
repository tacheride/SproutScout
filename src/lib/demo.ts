import { NextResponse } from "next/server";

export const DEMO_USER_ID = "demo-user-1";

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}
