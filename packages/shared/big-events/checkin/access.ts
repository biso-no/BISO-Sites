import "server-only";

/**
 * Who may check people in on which buses (plan K2, K3): active grants, and
 * bus contacts linked to an account, worked out at request time. The api
 * decides through this; the admin through its own `access.ts` (ruling R1).
 */

import { type Models, Query, type TablesDB } from "@repo/api";
import { listAll } from "../messages/load";
import { BIG_EVENT_TABLES } from "../tables";
import type { BigEventCheckinGrantRow } from "../types";
import { rowsWhereIn } from "../view/places";
import { pickText } from "../view/types";

export interface CheckinAccess {
  bigEventId: string;
  /** Every bus of the big event, or these. */
  busIds: string[] | "all";
  /** The latest moment any of the access runs out. */
  expiresAt: string;
  name: string;
  slug: string;
}

interface EventRow extends Models.Row {
  ends_at: string;
  name_en: string | null;
  name_no: string;
  slug: string;
  starts_at: string;
}

interface ContactBusRow extends Models.Row {
  big_event_id: string;
}

const T = BIG_EVENT_TABLES;
const DAY_MS = 86_400_000;

interface Merged {
  busIds: Set<string> | "all";
  expiresAt: number;
}

function merge(
  merged: Map<string, Merged>,
  eventId: string,
  busIds: string[] | "all",
  expiresAt: number
): void {
  const current = merged.get(eventId);
  if (!current) {
    merged.set(eventId, {
      busIds: busIds === "all" ? "all" : new Set(busIds),
      expiresAt,
    });
    return;
  }
  current.expiresAt = Math.max(current.expiresAt, expiresAt);
  if (busIds === "all") {
    current.busIds = "all";
  } else if (current.busIds !== "all") {
    for (const id of busIds) {
      current.busIds.add(id);
    }
  }
}

/**
 * The big events `userId` may check people in on, with their buses. Access
 * holds while the big event is published and not past its end + 1 day; a
 * grant also until it is revoked or expires (no expiry: the end + 1 day).
 * An empty `bus_ids` on any grant gives every bus.
 */
export async function checkinAccessFor(input: {
  db: TablesDB;
  /** The language of `name`; Norwegian when not given. */
  locale?: "no" | "en";
  now: Date;
  userId: string;
}): Promise<CheckinAccess[]> {
  const { db, now, userId } = input;
  if (!userId) {
    return [];
  }
  const published = await listAll<EventRow>(db, T.events, [
    Query.equal("status", ["published"]),
    Query.select(["$id", "ends_at", "name_en", "name_no", "slug", "starts_at"]),
  ]);
  const endOf = (event: EventRow) => Date.parse(event.ends_at) + DAY_MS;
  const events = new Map(
    published
      .filter((event) => now.getTime() <= endOf(event))
      .map((event) => [event.$id, event])
  );
  if (events.size === 0) {
    return [];
  }
  const [grants, contactBuses] = await Promise.all([
    listAll<BigEventCheckinGrantRow>(db, T.checkinGrants, [
      Query.equal("user_id", userId),
      Query.isNull("revoked_at"),
    ]),
    rowsWhereIn<ContactBusRow>(
      db,
      T.groups,
      "big_event_id",
      [...events.keys()],
      [
        Query.equal("kind", ["bus"]),
        Query.equal("contact_user_id", userId),
        Query.select(["$id", "big_event_id"]),
      ]
    ),
  ]);

  const merged = new Map<string, Merged>();
  for (const grant of grants) {
    const event = events.get(grant.big_event_id);
    const expires = grant.expires_at ? Date.parse(grant.expires_at) : null;
    if (
      !event ||
      grant.revoked_at ||
      (expires !== null && expires <= now.getTime())
    ) {
      continue;
    }
    const busIds = grant.bus_ids ?? [];
    merge(
      merged,
      event.$id,
      busIds.length > 0 ? busIds : "all",
      Math.min(expires ?? endOf(event), endOf(event))
    );
  }
  for (const bus of contactBuses) {
    const event = events.get(bus.big_event_id);
    if (event) {
      merge(merged, event.$id, [bus.$id], endOf(event));
    }
  }

  const locale = input.locale ?? "no";
  return [...merged]
    .flatMap(([eventId, access]) => {
      const event = events.get(eventId);
      return event ? [{ access, event }] : [];
    })
    .sort(
      (a, b) =>
        Date.parse(a.event.starts_at) - Date.parse(b.event.starts_at) ||
        a.event.slug.localeCompare(b.event.slug)
    )
    .map(
      ({ access, event }): CheckinAccess => ({
        bigEventId: event.$id,
        busIds:
          access.busIds === "all"
            ? "all"
            : [...access.busIds].sort((a, b) => a.localeCompare(b)),
        expiresAt: new Date(access.expiresAt).toISOString(),
        name: pickText(event.name_no, event.name_en, locale),
        slug: event.slug,
      })
    );
}

/** Whether `access` lets its holder see, scan and tick on that bus (K3). */
export function maySeeBus(
  access: CheckinAccess[],
  bigEventId: string,
  busId: string
): boolean {
  return access.some(
    (item) =>
      item.bigEventId === bigEventId &&
      (item.busIds === "all" || item.busIds.includes(busId))
  );
}
