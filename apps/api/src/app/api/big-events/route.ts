import { listMyBigEvents } from "@repo/shared/big-events/view/load";
import type { NextRequest } from "next/server";
import {
  bigEventsJson,
  resolveBigEventsCaller,
} from "@/lib/big-events-request";
import { corsPreflightResponse } from "@/lib/cors";

export const dynamic = "force-dynamic";

/** My visible big events, soonest first, for the app's Home card (C8). */
export async function GET(req: NextRequest) {
  try {
    const caller = await resolveBigEventsCaller(req);
    if (caller.response) {
      return caller.response;
    }
    const events = await listMyBigEvents({
      db: caller.db,
      locale: caller.locale,
      now: new Date(),
      userId: caller.userId,
    });
    return bigEventsJson(req, { events });
  } catch (error) {
    console.error("[big-events] Unexpected error:", error);
    return bigEventsJson(req, { error: "unexpected_error" }, 500);
  }
}

export function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req.headers.get("origin"));
}
