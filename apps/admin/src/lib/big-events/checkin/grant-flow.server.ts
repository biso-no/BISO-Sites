import "server-only";

import { createAdminClient } from "@repo/api/server";
import { checkinGrantStatus } from "@repo/shared/big-events/checkin/grant-status";
import type {
  BigEventCheckinGrantRow,
  BigEventGroupRow,
  BigEventRow,
} from "@repo/shared/big-events/types";
import { getBigEvent } from "@/app/(portal)/_actions/big-events";
import type { UserAuthContext } from "@/lib/authorization";
import { canManageCheckinGrant } from "@/lib/big-events/access";
import type { AdminDb, GrantedAccess } from "@/lib/big-events/action-helpers";
import {
  type CheckinRefusal,
  checkinIdSchema,
  defaultGrantExpiry,
  mergeIntoGrant,
  type PlannedGrant,
  refuse,
} from "./grants";
import { sendCheckinInvite } from "./invite.server";
import {
  busesById,
  createGrant,
  listEventBuses,
  listUserGrants,
  readGrant,
  updateGrant,
} from "./store";

/**
 * The steps the grant actions share: saving an invite, emailing it, and
 * finding a grant the caller may resend or revoke. Plain module: no
 * "use server".
 */

export interface FoundBigEvent {
  access: GrantedAccess;
  event: BigEventRow;
}

export type BusMap = Map<string, BigEventGroupRow>;

/**
 * Saves an invite for the account (ruling R13): it adds to an active grant
 * of theirs the caller may manage (`merged`), and is a new grant otherwise,
 * so a grant the caller can't manage is never changed.
 */
export async function saveInvite(input: {
  buses: BusMap;
  db: AdminDb;
  found: FoundBigEvent;
  grantedBy: string;
  now: Date;
  plan: PlannedGrant;
  userId: string;
}): Promise<{ merged: boolean; saved: BigEventCheckinGrantRow }> {
  const { buses, db, found, now, plan, userId } = input;
  const fallbackExpiry = defaultGrantExpiry(found.event);
  const grants = await listUserGrants(db, found.event.$id, userId);
  const existing = grants.find(
    (row) =>
      checkinGrantStatus(row, found.event, now) === "active" &&
      canManageCheckinGrant(found.access, row, buses)
  );
  if (existing) {
    const patch = mergeIntoGrant(existing, plan, fallbackExpiry);
    await updateGrant(db, existing.$id, patch);
    return { merged: true, saved: { ...existing, ...patch } };
  }
  const saved = await createGrant(db, {
    big_event_id: found.event.$id,
    bus_ids: plan.busIds,
    email: plan.email,
    expires_at: plan.expiresAt ?? fallbackExpiry,
    granted_by: input.grantedBy,
    invited_at: null,
    name: plan.name,
    revoked_at: null,
    user_id: userId,
  });
  return { merged: false, saved };
}

/** Emails the invite and stamps `invited_at` when it went out. */
export async function inviteAndStamp(
  ctx: UserAuthContext,
  found: FoundBigEvent,
  buses: BusMap,
  grant: BigEventCheckinGrantRow
): Promise<{ emailed: boolean; grant: BigEventCheckinGrantRow }> {
  const emailed = await sendCheckinInvite({
    buses,
    event: found.event,
    grant,
    inviterName: ctx.name || ctx.email || "BISO",
  });
  if (!emailed) {
    return { emailed, grant };
  }
  const { db } = await createAdminClient();
  const invitedAt = new Date().toISOString();
  await updateGrant(db, grant.$id, { invited_at: invitedAt });
  return { emailed, grant: { ...grant, invited_at: invitedAt } };
}

/** The grant by id, with its big event and buses, when the caller may manage it. */
export async function manageableGrant(grantId: string): Promise<
  | {
      buses: BusMap;
      found: FoundBigEvent;
      grant: BigEventCheckinGrantRow;
      ok: true;
    }
  | CheckinRefusal<"invalid" | "no_access" | "not_found">
> {
  const id = checkinIdSchema.safeParse(grantId);
  if (!id.success) {
    return refuse("invalid");
  }
  const { db } = await createAdminClient();
  const grant = await readGrant(db, id.data);
  if (!grant) {
    return refuse("not_found");
  }
  const found = await getBigEvent(grant.big_event_id);
  if (!found) {
    return refuse("no_access");
  }
  const buses = busesById(await listEventBuses(db, grant.big_event_id));
  if (!canManageCheckinGrant(found.access, grant, buses)) {
    return refuse("no_access");
  }
  return { buses, found, grant, ok: true };
}
