"use server";

import { createAdminClient } from "@repo/api/server";
import { checkinBoard } from "@repo/shared/big-events/checkin/board";
import {
  BusNotFoundError,
  loadBus,
} from "@repo/shared/big-events/checkin/bus-list";
import { checkinGrantStatus } from "@repo/shared/big-events/checkin/grant-status";
import { tick } from "@repo/shared/big-events/checkin/tick";
import type { BigEventCheckinGrantRow } from "@repo/shared/big-events/types";
import { requireAuth } from "@/lib/authorization";
import {
  canGrantEveryBus,
  canManageCheckinGrant,
  canManageGroup,
  canSeeCheckinGrant,
  canSeeGroup,
} from "@/lib/big-events/access";
import { revalidateBigEvent } from "@/lib/big-events/action-helpers";
import {
  type BusMap,
  type FoundBigEvent,
  inviteAndStamp,
  manageableGrant,
} from "@/lib/big-events/checkin/grant-flow.server";
import {
  type CheckinGrantView,
  type CheckinInviteInput,
  type CheckinRefusal,
  type CheckinTickInput,
  checkinGrantView,
  checkinInviteSchema,
  checkinTickSchema,
  contactViews,
  defaultGrantExpiry,
  grantableBuses,
  planCheckinGrant,
  refuse,
  sortGrantViews,
} from "@/lib/big-events/checkin/grants";
import type {
  CheckinBoard,
  CheckinGrantAnswer,
  CheckinGrantsList,
  CheckinInviteAnswer,
  CheckinTickAnswer,
} from "@/lib/big-events/checkin/results";
import {
  busesById,
  createGrant,
  findOrCreateUser,
  listEventBuses,
  listEventGrants,
  listUserGrants,
  updateGrant,
  withAccountNames,
} from "@/lib/big-events/checkin/store";
import { logAuditEvent } from "./audit-log";
import { getBigEvent } from "./big-events";

/**
 * The Check-in tab (plan K7): who may check people in on the buses (grants
 * by email and the automatic bus contacts), the live board and manual ticks.
 * Campus admins see and act only on their own campuses' buses (D2), also on
 * National big events: they manage grants naming only their buses (ruling
 * R10) and see grants with one of their buses or for every bus (R11). Which
 * buses a caller sees is decided here, through access.ts (ruling R1); the
 * shared core gets explicit bus ids. Expected refusals come back as
 * `{ ok: false, error }`; anything else throws. Audit logs carry ids only.
 */

const GRANT_RESOURCE = "big_event_checkin_grant";

type Ctx = Awaited<ReturnType<typeof requireAuth>>;

function viewOf(
  grant: BigEventCheckinGrantRow,
  found: FoundBigEvent,
  buses: BusMap,
  now: Date
): CheckinGrantView {
  return checkinGrantView(grant, {
    access: found.access,
    buses,
    event: found.event,
    now,
  });
}

function auditGrant(
  ctx: Ctx,
  action: string,
  grant: BigEventCheckinGrantRow,
  payload: Record<string, unknown> = {}
): Promise<void> {
  return logAuditEvent(ctx, action, {
    payload: { big_event_id: grant.big_event_id, ...payload },
    resourceId: grant.$id,
    resourceType: GRANT_RESOURCE,
  });
}

export async function listCheckinGrants(
  bigEventId: string
): Promise<CheckinGrantsList | CheckinRefusal<"no_access">> {
  const found = await getBigEvent(bigEventId);
  if (!found) {
    return refuse("no_access");
  }
  const { db, users } = await createAdminClient();
  const [busList, grants] = await Promise.all([
    listEventBuses(db, bigEventId),
    listEventGrants(db, bigEventId),
  ]);
  const buses = busesById(busList);
  const now = new Date();
  const grantable = grantableBuses(found.access, busList);
  const canGrantAllBuses = canGrantEveryBus(found.access);
  return {
    buses: grantable,
    canGrantAllBuses,
    canManage: canGrantAllBuses || grantable.length > 0,
    contacts: await withAccountNames(
      users,
      contactViews(found.access, busList)
    ),
    defaultExpiresAt: defaultGrantExpiry(found.event),
    // Other campuses' helpers stay hidden (R11).
    grants: sortGrantViews(
      grants
        .filter((grant) => canSeeCheckinGrant(found.access, grant, buses))
        .map((grant) => viewOf(grant, found, buses, now))
    ),
    ok: true,
  };
}

/**
 * Gives someone check-in access by email: finds or creates their account,
 * saves the grant and emails the invite (plan K2). Which buses the caller
 * may name is `planCheckinGrant`'s call (ruling R10). An active grant for the
 * same account that the caller may manage is changed instead of adding a
 * second one. A failed email keeps the grant (`emailed: false`).
 */
export async function inviteCheckinHelper(
  bigEventId: string,
  input: CheckinInviteInput
): Promise<
  CheckinInviteAnswer | CheckinRefusal<"invalid" | "no_access" | "not_found">
> {
  const ctx = await requireAuth();
  const found = await getBigEvent(bigEventId);
  if (!found) {
    return refuse("no_access");
  }
  const parsed = checkinInviteSchema.safeParse(input);
  if (!parsed.success) {
    return refuse("invalid");
  }
  const { db, users } = await createAdminClient();
  const buses = busesById(await listEventBuses(db, bigEventId));
  const now = new Date();
  const plan = planCheckinGrant(parsed.data, {
    access: found.access,
    buses,
    now,
  });
  if (!plan.ok) {
    return plan;
  }

  const userId = await findOrCreateUser(users, plan.email, plan.name);
  const existing = (await listUserGrants(db, bigEventId, userId)).find(
    (row) =>
      checkinGrantStatus(row, found.event, now) === "active" &&
      canManageCheckinGrant(found.access, row, buses)
  );
  const fallbackExpiry = defaultGrantExpiry(found.event);
  let saved: BigEventCheckinGrantRow;
  if (existing) {
    // No end chosen on a new invite keeps the grant's end.
    const patch = {
      bus_ids: plan.busIds,
      email: plan.email,
      expires_at: plan.expiresAt ?? existing.expires_at ?? fallbackExpiry,
      name: plan.name ?? existing.name,
    };
    await updateGrant(db, existing.$id, patch);
    saved = { ...existing, ...patch };
  } else {
    saved = await createGrant(db, {
      big_event_id: bigEventId,
      bus_ids: plan.busIds,
      email: plan.email,
      expires_at: plan.expiresAt ?? fallbackExpiry,
      granted_by: ctx.userId,
      invited_at: null,
      name: plan.name,
      revoked_at: null,
      user_id: userId,
    });
  }

  const { emailed, grant } = await inviteAndStamp(ctx, found, buses, saved);
  await auditGrant(ctx, "big_event.checkin_grant.invite", grant, {
    bus_ids: plan.busIds,
    emailed,
    expires_at: grant.expires_at,
    updated: Boolean(existing),
  });
  revalidateBigEvent(bigEventId);
  return { emailed, grant: viewOf(grant, found, buses, now), ok: true };
}

/** Emails an active grant's invite again. */
export async function resendCheckinInvite(
  grantId: string
): Promise<
  CheckinInviteAnswer | CheckinRefusal<"invalid" | "no_access" | "not_found">
> {
  const ctx = await requireAuth();
  const found = await manageableGrant(grantId);
  if (!found.ok) {
    return found;
  }
  const now = new Date();
  if (checkinGrantStatus(found.grant, found.found.event, now) !== "active") {
    return refuse("invalid");
  }
  const { emailed, grant } = await inviteAndStamp(
    ctx,
    found.found,
    found.buses,
    found.grant
  );
  await auditGrant(ctx, "big_event.checkin_grant.resend", grant, { emailed });
  revalidateBigEvent(grant.big_event_id);
  return {
    emailed,
    grant: viewOf(grant, found.found, found.buses, now),
    ok: true,
  };
}

/** Ends a grant's access now. Revoking twice keeps the first time. */
export async function revokeCheckinGrant(
  grantId: string
): Promise<
  CheckinGrantAnswer | CheckinRefusal<"invalid" | "no_access" | "not_found">
> {
  const ctx = await requireAuth();
  const found = await manageableGrant(grantId);
  if (!found.ok) {
    return found;
  }
  const now = new Date();
  let grant = found.grant;
  if (!grant.revoked_at) {
    const { db } = await createAdminClient();
    const revokedAt = now.toISOString();
    await updateGrant(db, grant.$id, { revoked_at: revokedAt });
    grant = { ...grant, revoked_at: revokedAt };
    await auditGrant(ctx, "big_event.checkin_grant.revoke", grant);
    revalidateBigEvent(grant.big_event_id);
  }
  return { grant: viewOf(grant, found.found, found.buses, now), ok: true };
}

/** Every bus the caller sees, both legs: "47/50" and who is missing. */
export async function getCheckinBoard(
  bigEventId: string
): Promise<CheckinBoard | CheckinRefusal<"no_access">> {
  const found = await getBigEvent(bigEventId);
  if (!found) {
    return refuse("no_access");
  }
  const { db } = await createAdminClient();
  const visible = (await listEventBuses(db, bigEventId)).filter((bus) =>
    canSeeGroup(found.access, bus)
  );
  const byId = busesById(visible);
  const board = await checkinBoard({
    busIds: visible.map((bus) => bus.$id),
    db,
    event: found.event,
  });
  return {
    buses: board.buses.map((bus) => {
      const row = byId.get(bus.id);
      return {
        ...bus,
        canTick: row ? canManageGroup(found.access, row) : false,
        departsAt: {
          home: row?.home_departs_at ?? null,
          out: row?.out_departs_at ?? null,
        },
      };
    }),
    ok: true,
  };
}

/**
 * Checks someone in by hand on a bus the caller manages, or undoes it. The
 * log names the admin as the helper (method `manual`).
 */
export async function tickFromAdmin(
  bigEventId: string,
  input: CheckinTickInput
): Promise<
  | CheckinTickAnswer
  | CheckinRefusal<"invalid" | "no_access" | "not_found" | "not_on_bus">
> {
  const ctx = await requireAuth();
  const found = await getBigEvent(bigEventId);
  if (!found) {
    return refuse("no_access");
  }
  const parsed = checkinTickSchema.safeParse(input);
  if (!parsed.success) {
    return refuse("invalid");
  }
  const { busId, leg, participantId, undo = false } = parsed.data;
  const { db } = await createAdminClient();
  try {
    const bus = await loadBus(db, found.event, busId);
    if (!canManageGroup(found.access, bus)) {
      return refuse("no_access");
    }
    const result = await tick({
      busId,
      byUserId: ctx.userId,
      db,
      event: found.event,
      leg,
      now: new Date(),
      participantId,
      undo,
    });
    if ("error" in result) {
      return refuse(result.error);
    }
    await logAuditEvent(
      ctx,
      undo ? "big_event.checkin.undo" : "big_event.checkin.tick",
      {
        payload: { bus_id: busId, leg, participant_id: participantId },
        resourceId: bigEventId,
        resourceType: "big_event",
      }
    );
    return { ...result, ok: true };
  } catch (error) {
    if (error instanceof BusNotFoundError) {
      return refuse("not_found");
    }
    throw error;
  }
}
