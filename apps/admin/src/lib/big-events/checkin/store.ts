import "server-only";

import { ID, Query } from "@repo/api";
import { appwriteErrorStatus } from "@repo/api/errors";
import type { createAdminClient } from "@repo/api/server";
import { BIG_EVENT_TABLES } from "@repo/shared/big-events/tables";
import type {
  BigEventCheckinGrantRow,
  BigEventGroupRow,
} from "@repo/shared/big-events/types";
import type { AdminDb } from "@/lib/big-events/action-helpers";
import { listAllRows } from "@/lib/big-events/list-rows";
import type { CheckinContactView } from "./grants";

/**
 * Reads and writes for the Check-in tab's actions: the big event's buses,
 * its check-in grants and the accounts they are for. Callers decide access
 * first. Plain module: no "use server".
 */

type AdminUsers = Awaited<ReturnType<typeof createAdminClient>>["users"];

const DATABASE_ID = "app";
const GRANTS = BIG_EVENT_TABLES.checkinGrants;
const BAD_REQUEST = 400;
const CONFLICT = 409;

export function listEventBuses(
  db: AdminDb,
  bigEventId: string
): Promise<BigEventGroupRow[]> {
  return listAllRows<BigEventGroupRow>(db, BIG_EVENT_TABLES.groups, [
    Query.equal("big_event_id", [bigEventId]),
    Query.equal("kind", ["bus"]),
  ]);
}

export function busesById(
  buses: BigEventGroupRow[]
): Map<string, BigEventGroupRow> {
  return new Map(buses.map((bus) => [bus.$id, bus]));
}

export function listEventGrants(
  db: AdminDb,
  bigEventId: string
): Promise<BigEventCheckinGrantRow[]> {
  return listAllRows<BigEventCheckinGrantRow>(db, GRANTS, [
    Query.equal("big_event_id", [bigEventId]),
  ]);
}

/** The account's grants on the big event that aren't revoked. */
export function listUserGrants(
  db: AdminDb,
  bigEventId: string,
  userId: string
): Promise<BigEventCheckinGrantRow[]> {
  return listAllRows<BigEventCheckinGrantRow>(db, GRANTS, [
    Query.equal("big_event_id", [bigEventId]),
    Query.equal("user_id", [userId]),
    Query.isNull("revoked_at"),
  ]);
}

export async function readGrant(
  db: AdminDb,
  grantId: string
): Promise<BigEventCheckinGrantRow | null> {
  const { rows } = await db.listRows<BigEventCheckinGrantRow>(
    DATABASE_ID,
    GRANTS,
    [Query.equal("$id", [grantId]), Query.limit(1)]
  );
  return rows[0] ?? null;
}

export type GrantFields = Pick<
  BigEventCheckinGrantRow,
  | "big_event_id"
  | "bus_ids"
  | "email"
  | "expires_at"
  | "granted_by"
  | "invited_at"
  | "name"
  | "revoked_at"
  | "user_id"
>;

export function createGrant(
  db: AdminDb,
  fields: GrantFields
): Promise<BigEventCheckinGrantRow> {
  return db.createRow<BigEventCheckinGrantRow>(
    DATABASE_ID,
    GRANTS,
    ID.unique(),
    fields
  );
}

export async function updateGrant(
  db: AdminDb,
  grantId: string,
  patch: Partial<GrantFields>
): Promise<void> {
  await db.updateRow<BigEventCheckinGrantRow>(
    DATABASE_ID,
    GRANTS,
    grantId,
    patch
  );
}

async function findUserId(
  users: AdminUsers,
  email: string
): Promise<string | null> {
  const found = await users.list({
    queries: [Query.equal("email", email), Query.limit(1)],
  });
  return found.users[0]?.$id ?? null;
}

/**
 * The account with this email, created when there is none (as scanners).
 * When it was created meanwhile (409), the new account is found again. Null
 * when Appwrite refuses the address (400), or says it exists but it can't
 * be found; other failures throw.
 */
export async function findOrCreateUser(
  users: AdminUsers,
  email: string,
  name: string | null
): Promise<string | null> {
  const existing = await findUserId(users, email);
  if (existing) {
    return existing;
  }
  try {
    const created = await users.create({
      email,
      name: name ?? undefined,
      userId: ID.unique(),
    });
    return created.$id;
  } catch (error) {
    const status = appwriteErrorStatus(error);
    if (status === CONFLICT) {
      return await findUserId(users, email);
    }
    if (status === BAD_REQUEST) {
      return null;
    }
    throw error;
  }
}

/** Bus contacts without a contact name get their account's name. */
export function withAccountNames(
  users: AdminUsers,
  contacts: CheckinContactView[]
): Promise<CheckinContactView[]> {
  return Promise.all(
    contacts.map(async (contact) => {
      if (contact.name) {
        return contact;
      }
      const user = await users
        .get({ userId: contact.userId })
        .catch(() => null);
      return { ...contact, name: user?.name || user?.email || null };
    })
  );
}
