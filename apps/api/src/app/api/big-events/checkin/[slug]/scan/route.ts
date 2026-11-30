import { BusNotFoundError } from "@repo/shared/big-events/checkin/bus-list";
import { scanForBus } from "@repo/shared/big-events/checkin/scan";
import { readMemberPassSecret } from "@repo/shared/utils/member-pass";
import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  gateBus,
  gateFailure,
  isRateLimited,
  legSchema,
  readJsonBody,
} from "@/lib/big-events-checkin";
import {
  bigEventsJson,
  resolveBigEventsCaller,
} from "@/lib/big-events-request";
import { corsPreflightResponse } from "@/lib/cors";

export const dynamic = "force-dynamic";

const MAX_CODE_LENGTH = 256;

const bodySchema = z.object({
  busId: z.string().min(1).max(64),
  code: z.string().trim().min(1).max(MAX_CODE_LENGTH),
  leg: legSchema,
});

/**
 * Scans a member pass for one bus and leg (K4). The caller's access to that
 * bus is re-checked on every call. Names, phones and codes are never logged.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const caller = await resolveBigEventsCaller(req);
    if (caller.response) {
      return caller.response;
    }
    const secret = readMemberPassSecret();
    if (!secret) {
      console.error("[big-events] MEMBER_PASS_SECRET is not configured");
      return bigEventsJson(req, { error: "not_configured" }, 503);
    }
    const body = bodySchema.safeParse(await readJsonBody(req));
    if (!body.success) {
      return bigEventsJson(req, { error: "invalid_body" }, 400);
    }
    const now = new Date();
    if (isRateLimited(caller.userId, now)) {
      return bigEventsJson(req, { error: "rate_limited" }, 429);
    }
    const { slug } = await params;
    const gate = await gateBus({
      busId: body.data.busId,
      db: caller.db,
      locale: caller.locale,
      now,
      slug,
      userId: caller.userId,
    });
    if (!gate.ok) {
      return gateFailure(req, gate);
    }
    const answer = await scanForBus({
      busId: body.data.busId,
      byUserId: caller.userId,
      code: body.data.code,
      db: caller.db,
      event: gate.event,
      leg: body.data.leg,
      now,
      secret,
    });
    return bigEventsJson(req, answer);
  } catch (error) {
    if (error instanceof BusNotFoundError) {
      return bigEventsJson(req, { error: "not_found" }, 404);
    }
    console.error("[big-events] Check-in scan failed:", error);
    return bigEventsJson(req, { error: "unexpected_error" }, 500);
  }
}

export function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req.headers.get("origin"));
}
