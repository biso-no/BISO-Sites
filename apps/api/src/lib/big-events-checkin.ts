import { Query } from "@repo/api";
import type { createAdminClient } from "@repo/api/server";
import {
  type CheckinAccess,
  checkinAccessFor,
  maySeeBus,
} from "@repo/shared/big-events/checkin/access";
import { BIG_EVENT_TABLES, GROUP_LEGS } from "@repo/shared/big-events/tables";
import type { BigEventRow } from "@repo/shared/big-events/types";
import { createRateLimiter } from "@repo/shared/member-pass/rate-limit";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { bigEventsJson } from "@/lib/big-events-request";

type Db = Awaited<ReturnType<typeof createAdminClient>>["db"];

// Per caller, per server instance: the member-pass scan limit (60 a minute),
// kept apart from it so check-in doesn't eat the staff scanner's budget.
const checkinRateLimiter = createRateLimiter({ limit: 60, windowMs: 60_000 });

export const legSchema = z.enum(GROUP_LEGS);

export function isRateLimited(userId: string, now: Date): boolean {
  return !checkinRateLimiter(userId, now.getTime());
}

export async function readJsonBody(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

/** The published big event with this slug, else null (draft counts as none). */
export async function findPublishedEvent(
  db: Db,
  slug: string
): Promise<BigEventRow | null> {
  const { rows } = await db.listRows<BigEventRow>(
    "app",
    BIG_EVENT_TABLES.events,
    [Query.equal("slug", slug), Query.limit(1)]
  );
  const event = rows[0];
  return event && event.status === "published" ? event : null;
}

export type BusGate =
  | { event: BigEventRow; ok: true }
  | { ok: false; status: 403 | 404 };

/** The event by slug plus whether the caller may work this bus (K3). */
export async function gateBus(input: {
  busId: string;
  db: Db;
  locale: "no" | "en";
  now: Date;
  slug: string;
  userId: string;
}): Promise<BusGate> {
  const { busId, db, slug, userId } = input;
  const event = await findPublishedEvent(db, slug);
  if (!event) {
    return { ok: false, status: 404 };
  }
  const access: CheckinAccess[] = await checkinAccessFor({
    db,
    locale: input.locale,
    now: input.now,
    userId,
  });
  if (!maySeeBus(access, event.$id, busId)) {
    return { ok: false, status: 403 };
  }
  return { event, ok: true };
}

export function gateFailure(req: NextRequest, gate: { status: 403 | 404 }) {
  return bigEventsJson(
    req,
    { error: gate.status === 403 ? "no_access" : "not_found" },
    gate.status
  );
}
