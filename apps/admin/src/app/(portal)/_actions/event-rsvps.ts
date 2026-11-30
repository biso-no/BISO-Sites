"use server";

import { type Models, Query } from "@repo/api";
import { createAdminClient } from "@repo/api/server";
import type { Events, Users } from "@repo/api/types/appwrite";
import {
  EVENT_RSVPS_TABLE,
  type EventRsvpStatus,
} from "@repo/shared/utils/event-rsvp";
import { requireAuth, type UserAuthContext } from "@/lib/authorization";
import { getContentOwnership } from "@/lib/content-authorization";
import { withNationalEventScope } from "@/lib/event-scope";
import { hasRowAccess } from "@/lib/utils/authorization";

const RSVP_PAGE_SIZE = 200;
const USER_LOOKUP_CHUNK = 100;

type AdminDb = Awaited<ReturnType<typeof createAdminClient>>["db"];

export interface EventRsvpEntry {
  email: string | null;
  name: string | null;
  status: EventRsvpStatus;
  updatedAt: string;
  userId: string;
}

interface EventRsvpRow {
  $id: string;
  $updatedAt: string;
  status: EventRsvpStatus;
  user_id: string;
}

/**
 * Whether the caller can see the event (relationship ownership with scalar
 * fallback for pre-backfill rows). False when missing or out of scope, so the
 * caller fails closed.
 */
async function canSeeEvent(
  db: AdminDb,
  ctx: UserAuthContext,
  eventId: string
): Promise<boolean> {
  const response = await db.listRows<Events>("app", "events", [
    Query.equal("$id", eventId),
    Query.limit(1),
  ]);
  const event = response.rows[0];
  if (!event) {
    return false;
  }
  const ownership = getContentOwnership(event, { legacyFallback: true });
  return hasRowAccess(ctx, ownership.campus, ownership.department);
}

async function listRsvpRows(
  db: AdminDb,
  eventId: string
): Promise<EventRsvpRow[]> {
  const rows: EventRsvpRow[] = [];
  let cursor: string | null = null;
  for (;;) {
    const queries: string[] = [
      Query.equal("event_id", eventId),
      Query.orderAsc("$id"),
      Query.limit(RSVP_PAGE_SIZE),
    ];
    if (cursor) {
      queries.push(Query.cursorAfter(cursor));
    }
    const page = await db.listRows<EventRsvpRow & Models.Row>(
      "app",
      EVENT_RSVPS_TABLE,
      queries
    );
    rows.push(...page.rows);
    if (page.rows.length < RSVP_PAGE_SIZE) {
      break;
    }
    cursor = page.rows.at(-1)?.$id ?? null;
    if (!cursor) {
      break;
    }
  }
  return rows;
}

async function loadProfiles(
  db: AdminDb,
  userIds: string[]
): Promise<Map<string, { email: string | null; name: string | null }>> {
  const profiles = new Map<
    string,
    { email: string | null; name: string | null }
  >();
  for (let i = 0; i < userIds.length; i += USER_LOOKUP_CHUNK) {
    const chunk = userIds.slice(i, i + USER_LOOKUP_CHUNK);
    const page = await db.listRows<Users>("app", "user", [
      Query.equal("$id", chunk),
      Query.select(["$id", "name", "email"]),
      Query.limit(USER_LOOKUP_CHUNK),
    ]);
    for (const profile of page.rows) {
      profiles.set(profile.$id, {
        email: profile.email ?? null,
        name: profile.name ?? null,
      });
    }
  }
  return profiles;
}

/** Everyone who answered the event's RSVP, with their name and email. */
export async function listEventRsvps(
  eventId: string
): Promise<EventRsvpEntry[]> {
  const ctx = withNationalEventScope(await requireAuth());
  const { db } = await createAdminClient();

  if (!(await canSeeEvent(db, ctx, eventId))) {
    return [];
  }

  const rows = await listRsvpRows(db, eventId);
  const profiles = await loadProfiles(db, [
    ...new Set(rows.map((row) => row.user_id)),
  ]);

  return rows.map((row) => ({
    email: profiles.get(row.user_id)?.email ?? null,
    name: profiles.get(row.user_id)?.name ?? null,
    status: row.status,
    updatedAt: row.$updatedAt,
    userId: row.user_id,
  }));
}
