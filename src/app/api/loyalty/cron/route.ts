import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { retryPendingLoyaltyNotifications } from "@/lib/loyalty";
import { apiError, apiOk } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

function isAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || cronSecret.length < 16) return false;
  const header = request.headers.get("authorization") || "";
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(header, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function runCron(request: NextRequest) {
  if (!isAuthorized(request)) {
    return apiError("Unauthorized.", 401);
  }
  const summary = await retryPendingLoyaltyNotifications(25);
  return apiOk(summary);
}

export async function POST(request: NextRequest) {
  return runCron(request);
}

export async function GET(request: NextRequest) {
  return runCron(request);
}
