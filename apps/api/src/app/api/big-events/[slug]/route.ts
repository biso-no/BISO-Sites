import { loadMyView } from "@repo/shared/big-events/view/load";
import type { NextRequest } from "next/server";
import {
  bigEventsJson,
  resolveBigEventsCaller,
} from "@/lib/big-events-request";
import { corsPreflightResponse } from "@/lib/cors";

export const dynamic = "force-dynamic";

/**
 * My trip view (C8). An unknown, draft or finished big event all answer 404
 * `not_found`; a signed-in student who is not on the list gets 403.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const caller = await resolveBigEventsCaller(req);
    if (caller.response) {
      return caller.response;
    }
    const { slug } = await params;
    const result = await loadMyView({
      db: caller.db,
      locale: caller.locale,
      now: new Date(),
      slug,
      userId: caller.userId,
    });
    if (result.status === "ok") {
      return bigEventsJson(req, { view: result.view });
    }
    if (result.status === "not_participant") {
      return bigEventsJson(req, { error: "not_participant" }, 403);
    }
    return bigEventsJson(req, { error: "not_found" }, 404);
  } catch (error) {
    console.error("[big-events] Unexpected error:", error);
    return bigEventsJson(req, { error: "unexpected_error" }, 500);
  }
}

export function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req.headers.get("origin"));
}
