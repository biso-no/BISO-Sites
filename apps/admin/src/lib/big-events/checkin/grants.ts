import {
  type CheckinGrantStatus,
  checkinAccessEnd,
  checkinGrantStatus,
  grantEndsAt,
} from "@repo/shared/big-events/checkin/grant-status";
import { GROUP_LEGS } from "@repo/shared/big-events/tables";
import type {
  BigEventCheckinGrantRow,
  BigEventGroupRow,
  BigEventRow,
} from "@repo/shared/big-events/types";
import { z } from "zod";
import {
  type BigEventAccess,
  canGrantEveryBus,
  canManageCheckinGrant,
  canManageGroup,
  canSeeGroup,
} from "@/lib/big-events/access";

/**
 * The pure side of the Check-in tab's actions (plan K2, K7): what an invite
 * may grant, and how grants and bus contacts show to the caller. Campus
 * admins grant only their own campuses' buses (ruling R10), and see those
 * buses by name and other campuses' buses only as a count. Plain module: no
 * "use server".
 */

export type CheckinError =
  | "ended"
  | "invalid"
  | "no_access"
  | "not_found"
  | "not_on_bus";

export interface CheckinRefusal<E extends CheckinError = CheckinError> {
  error: E;
  ok: false;
}

export function refuse<E extends CheckinError>(error: E): CheckinRefusal<E> {
  return { error, ok: false };
}

export type CheckinBus = Pick<
  BigEventGroupRow,
  "$id" | "campus_id" | "contact_name" | "contact_user_id" | "name"
>;

/** Matches the grants table's `email` and `name` columns. */
const MAX_EMAIL_LENGTH = 320;
const MAX_NAME_LENGTH = 120;
const MAX_BUSES = 100;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const checkinIdSchema = z.string().min(1).max(36);

export const checkinInviteSchema = z.object({
  /** Empty for every bus of the big event. */
  busIds: z.array(checkinIdSchema).max(MAX_BUSES),
  email: z.string().max(MAX_EMAIL_LENGTH * 2),
  /** No end date: the big event's end + 1 day. */
  expiresAt: z.string().max(40).nullish(),
  name: z
    .string()
    .max(MAX_NAME_LENGTH * 2)
    .nullish(),
});
export type CheckinInviteInput = z.input<typeof checkinInviteSchema>;

export const checkinTickSchema = z.object({
  busId: checkinIdSchema,
  leg: z.enum(GROUP_LEGS),
  participantId: checkinIdSchema,
  undo: z.boolean().optional(),
});
export type CheckinTickInput = z.input<typeof checkinTickSchema>;

export interface PlannedGrant {
  /** Empty for every bus. */
  busIds: string[];
  email: string;
  /** The chosen end, or null when none was chosen. */
  expiresAt: string | null;
  name: string | null;
  ok: true;
}

/** The end a grant gets when none is chosen: the big event's end + 1 day. */
export function defaultGrantExpiry(
  event: Pick<BigEventRow, "ends_at">
): string {
  return new Date(checkinAccessEnd(event)).toISOString();
}

function normaliseEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_RE.test(email)
    ? email
    : null;
}

/** undefined: a date that can't be read or isn't in the future. */
function parseExpiry(
  raw: string | null | undefined,
  now: Date
): string | null | undefined {
  if (!raw?.trim()) {
    return null;
  }
  const time = Date.parse(raw);
  if (Number.isNaN(time) || time <= now.getTime()) {
    return undefined;
  }
  return new Date(time).toISOString();
}

/**
 * What an invite grants, or why it can't. A grant for every bus takes full
 * access; named buses must be buses of the big event the caller manages.
 */
export function planCheckinGrant(
  input: z.output<typeof checkinInviteSchema>,
  ctx: {
    access: BigEventAccess;
    buses: ReadonlyMap<string, CheckinBus>;
    now: Date;
  }
): PlannedGrant | CheckinRefusal<"invalid" | "no_access" | "not_found"> {
  const email = normaliseEmail(input.email);
  const name = input.name?.trim() || null;
  const expiresAt = parseExpiry(input.expiresAt, ctx.now);
  if (
    email === null ||
    (name !== null && name.length > MAX_NAME_LENGTH) ||
    expiresAt === undefined
  ) {
    return refuse("invalid");
  }
  const busIds = [...new Set(input.busIds)];
  if (busIds.length === 0 && !canGrantEveryBus(ctx.access)) {
    return refuse("no_access");
  }
  for (const id of busIds) {
    const bus = ctx.buses.get(id);
    if (!bus) {
      return refuse("not_found");
    }
    if (!canManageGroup(ctx.access, bus)) {
      return refuse("no_access");
    }
  }
  return { busIds, email, expiresAt, name, ok: true };
}

/** The fields an invite sets on an existing grant. */
export type GrantPatch = Pick<
  BigEventCheckinGrantRow,
  "bus_ids" | "email" | "expires_at" | "name"
>;

/**
 * What a new invite makes of an active grant the caller may manage (ruling
 * R13): re-inviting adds and never narrows. Every bus stays every bus, and
 * choosing every bus gives every bus; otherwise the buses are joined. The
 * later end is kept, a missing end counting as `defaultEnd`. Narrowing is
 * Fjern (revoke), then a new invite.
 */
export function mergeIntoGrant(
  existing: Pick<BigEventCheckinGrantRow, "bus_ids" | "expires_at" | "name">,
  plan: Pick<PlannedGrant, "busIds" | "email" | "expiresAt" | "name">,
  defaultEnd: string
): GrantPatch {
  const own = existing.bus_ids ?? [];
  const everyBus = own.length === 0 || plan.busIds.length === 0;
  const current = existing.expires_at ?? defaultEnd;
  const chosen = plan.expiresAt ?? defaultEnd;
  return {
    bus_ids: everyBus ? [] : [...new Set([...own, ...plan.busIds])],
    email: plan.email,
    expires_at: Date.parse(chosen) > Date.parse(current) ? chosen : current,
    name: plan.name ?? existing.name,
  };
}

export interface CheckinBusRef {
  id: string;
  name: string;
}

export interface CheckinGrantView {
  /** For every bus of the big event. */
  allBuses: boolean;
  /** The named buses the caller sees. */
  buses: CheckinBusRef[];
  /** Whether the caller may resend or revoke it. */
  canManage: boolean;
  createdAt: string;
  email: string;
  /** When the access runs out: never after the big event's end + 1 day. */
  expiresAt: string;
  id: string;
  invitedAt: string | null;
  name: string | null;
  /** Named buses of campuses the caller doesn't see ("another campus's bus"). */
  otherCampusBuses: number;
  revokedAt: string | null;
  status: CheckinGrantStatus;
}

export type CheckinGrantFields = Pick<
  BigEventCheckinGrantRow,
  | "$createdAt"
  | "$id"
  | "bus_ids"
  | "email"
  | "expires_at"
  | "invited_at"
  | "name"
  | "revoked_at"
>;

const byName = (a: string, b: string) =>
  a.localeCompare(b, "nb", { numeric: true });

/**
 * The grant as the caller sees it. Named buses no longer on the big event
 * are left out: they give nobody anything.
 */
export function checkinGrantView(
  grant: CheckinGrantFields,
  ctx: {
    access: BigEventAccess;
    buses: ReadonlyMap<string, CheckinBus>;
    event: Pick<BigEventRow, "ends_at">;
    now: Date;
  }
): CheckinGrantView {
  const named = (grant.bus_ids ?? []).flatMap((id) => {
    const bus = ctx.buses.get(id);
    return bus ? [bus] : [];
  });
  const seen = named.filter((bus) => canSeeGroup(ctx.access, bus));
  return {
    allBuses: (grant.bus_ids ?? []).length === 0,
    buses: seen
      .map((bus) => ({ id: bus.$id, name: bus.name }))
      .sort((a, b) => byName(a.name, b.name)),
    canManage: canManageCheckinGrant(ctx.access, grant, ctx.buses),
    createdAt: grant.$createdAt,
    email: grant.email,
    expiresAt: new Date(grantEndsAt(grant, ctx.event)).toISOString(),
    id: grant.$id,
    invitedAt: grant.invited_at,
    name: grant.name,
    otherCampusBuses: named.length - seen.length,
    revokedAt: grant.revoked_at,
    status: checkinGrantStatus(grant, ctx.event, ctx.now),
  };
}

/** Active grants first, then by name (or email). */
export function sortGrantViews(views: CheckinGrantView[]): CheckinGrantView[] {
  const rank = (view: CheckinGrantView) => (view.status === "active" ? 0 : 1);
  return [...views].sort(
    (a, b) => rank(a) - rank(b) || byName(a.name ?? a.email, b.name ?? b.email)
  );
}

export interface GrantableBus extends CheckinBusRef {
  /**
   * The bus contact's name while they have no automatic access (no
   * account on the bus), so the tab can offer to give them access (R9).
   */
  contactName: string | null;
}

/** The buses the caller may name in a grant, by name (ruling R10). */
export function grantableBuses(
  access: BigEventAccess,
  buses: CheckinBus[]
): GrantableBus[] {
  return buses
    .filter((bus) => canManageGroup(access, bus))
    .map((bus) => ({
      contactName: bus.contact_user_id
        ? null
        : bus.contact_name?.trim() || null,
      id: bus.$id,
      name: bus.name,
    }))
    .sort((a, b) => byName(a.name, b.name));
}

export interface CheckinContactView {
  busId: string;
  busName: string;
  /** The bus's contact name, when it has one. */
  name: string | null;
  userId: string;
}

/**
 * The automatic helpers (plan K2): the contacts with an account on the
 * buses the caller sees, by bus.
 */
export function contactViews(
  access: BigEventAccess,
  buses: CheckinBus[]
): CheckinContactView[] {
  return buses
    .filter((bus) => canSeeGroup(access, bus))
    .sort((a, b) => byName(a.name, b.name))
    .flatMap((bus) =>
      bus.contact_user_id
        ? [
            {
              busId: bus.$id,
              busName: bus.name,
              name: bus.contact_name?.trim() || null,
              userId: bus.contact_user_id,
            },
          ]
        : []
    );
}
