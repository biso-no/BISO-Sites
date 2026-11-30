import { BusNotFoundError } from "@repo/shared/big-events/checkin/bus-list";
import { tick } from "@repo/shared/big-events/checkin/tick";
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

const bodySchema = z.object({
  busId: z.string().min(1).max(64),
  leg: legSchema,
  participantId: z.string().min(1).max(64),
  undo: z.boolean().optional(),
});

/**
 * Ticks someone on a bus's list by hand, or undoes it (D10). Someone who
 * isn't seated on that bus and leg answers 400 `not_on_bus`.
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
    const result = await tick({
      busId: body.data.busId,
      byUserId: caller.userId,
      db: caller.db,
      event: gate.event,
      leg: body.data.leg,
      now,
      participantId: body.data.participantId,
      undo: body.data.undo ?? false,
    });
    if ("error" in result) {
      return bigEventsJson(req, { error: "not_on_bus" }, 400);
    }
    return bigEventsJson(req, result);
  } catch (error) {
    if (error instanceof BusNotFoundError) {
      return bigEventsJson(req, { error: "not_found" }, 404);
    }
    console.error("[big-events] Check-in tick failed:", error);
    return bigEventsJson(req, { error: "unexpected_error" }, 500);
  }
}

export function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req.headers.get("origin"));
}
