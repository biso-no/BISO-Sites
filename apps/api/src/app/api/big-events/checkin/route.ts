import { Query } from "@repo/api";
import {
  checkinAccessFor,
  maySeeBus,
} from "@repo/shared/big-events/checkin/access";
import { listAll } from "@repo/shared/big-events/messages/load";
import { BIG_EVENT_TABLES } from "@repo/shared/big-events/tables";
import type { BigEventGroupRow } from "@repo/shared/big-events/types";
import type { NextRequest } from "next/server";
import {
  bigEventsJson,
  resolveBigEventsCaller,
} from "@/lib/big-events-request";
import { corsPreflightResponse } from "@/lib/cors";

export const dynamic = "force-dynamic";

/**
 * The big events the caller may check people in on, each with only the buses
 * they may scan (K3, K6). No access at all answers 403 `no_access`.
 */
export async function GET(req: NextRequest) {
  try {
    const caller = await resolveBigEventsCaller(req);
    if (caller.response) {
      return caller.response;
    }
    const { db, locale, userId } = caller;
    const access = await checkinAccessFor({
      db,
      locale,
      now: new Date(),
      userId,
    });
    const events: unknown[] = [];
    for (const item of access) {
      const groups = await listAll<BigEventGroupRow>(
        db,
        BIG_EVENT_TABLES.groups,
        [
          Query.equal("big_event_id", item.bigEventId),
          Query.equal("kind", ["bus"]),
        ]
      );
      const buses = groups
        .filter((bus) => maySeeBus(access, item.bigEventId, bus.$id))
        .sort((a, b) => a.name.localeCompare(b.name, locale, { numeric: true }))
        .map((bus) => ({
          campusId: bus.campus_id,
          homeDepartsAt: bus.home_departs_at,
          id: bus.$id,
          name: bus.name,
          outDepartsAt: bus.out_departs_at,
        }));
      if (buses.length > 0) {
        events.push({
          buses,
          legs: ["out", "home"],
          name: item.name,
          slug: item.slug,
        });
      }
    }
    if (events.length === 0) {
      return bigEventsJson(req, { error: "no_access" }, 403);
    }
    return bigEventsJson(req, { events });
  } catch (error) {
    console.error("[big-events] Check-in access failed:", error);
    return bigEventsJson(req, { error: "unexpected_error" }, 500);
  }
}

export function OPTIONS(req: NextRequest) {
  return corsPreflightResponse(req.headers.get("origin"));
}
