import "server-only";

import { createAdminClient } from "@repo/api/server";
import type {
  BigEventCheckinGrantRow,
  BigEventGroupRow,
  BigEventRow,
} from "@repo/shared/big-events/types";
import { getBigEvent } from "@/app/(portal)/_actions/big-events";
import type { UserAuthContext } from "@/lib/authorization";
import { canManageCheckinGrant } from "@/lib/big-events/access";
import type { GrantedAccess } from "@/lib/big-events/action-helpers";
import { type CheckinRefusal, checkinIdSchema, refuse } from "./grants";
import { sendCheckinInvite } from "./invite.server";
import { busesById, listEventBuses, readGrant, updateGrant } from "./store";

/**
 * The steps the grant actions share: emailing an invite, and finding a grant
 * the caller may resend or revoke. Plain module: no "use server".
 */

export interface FoundBigEvent {
  access: GrantedAccess;
  event: BigEventRow;
}

export type BusMap = Map<string, BigEventGroupRow>;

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
