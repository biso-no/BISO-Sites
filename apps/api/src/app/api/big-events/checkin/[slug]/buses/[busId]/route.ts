import {
  BusNotFoundError,
  busList,
} from "@repo/shared/big-events/checkin/bus-list";
import type { NextRequest } from "next/server";
import { gateBus, gateFailure, legSchema } from "@/lib/big-events-checkin";
import {
  bigEventsJson,
  resolveBigEventsCaller,
} from "@/lib/big-events-request";
import { corsPreflightResponse } from "@/lib/cors";

export const dynamic = "force-dynamic";

/** One bus's list on one leg (K5), for helpers with access to that bus. */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ busId: string; slug: string }> }
) {
  try {
    const caller = await resolveBigEventsCaller(req);
    if (caller.response) {
      return caller.response;
    }
    const leg = legSchema.safeParse(new URL(req.url).searchParams.get("leg"));
    if (!leg.success) {
      return bigEventsJson(req, { error: "invalid_body" }, 400);
    }
    const { busId, slug } = await params;
    const gate = await gateBus({
      busId,
      db: caller.db,
      locale: caller.locale,
      now: new Date(),
      slug,
      userId: caller.userId,
    });
    if (!gate.ok) {
      return gateFailure(req, gate);
    }
    const list = await busList({
      busId,
      db: caller.db,
      event: gate.event,
      leg: leg.data,
      locale: caller.locale,
    });
    return bigEventsJson(req, list);
  } catch (error) {
    if (error instanceof BusNotFoundError) {
      return bigEventsJson(req, { error: "not_found" }, 404);
    }
    console.error("[big-events] Bus list failed:", error);
    return bigEventsJson(req, { error: "unexpected_error" }, 500);
  }
}

export function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req.headers.get("origin"));
}
