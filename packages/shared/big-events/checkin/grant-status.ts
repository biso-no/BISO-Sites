/**
 * Whether a check-in grant gives access (plan K2): not revoked, not past its
 * own end, and never past the big event's end + 1 day. The big event must
 * also be published (`checkinAccessFor` checks that). Pure, so the api's
 * access and the admin's status labels share one rule.
 */

import type { BigEventCheckinGrantRow, BigEventRow } from "../types";

export type CheckinGrantStatus = "active" | "expired" | "revoked";

const DAY_MS = 86_400_000;

/** The big event's end + 1 day: no check-in access lasts longer (K2). */
export function checkinAccessEnd(event: Pick<BigEventRow, "ends_at">): number {
  return Date.parse(event.ends_at) + DAY_MS;
}

/** When the grant runs out: its own end, at the latest `checkinAccessEnd`. */
export function grantEndsAt(
  grant: Pick<BigEventCheckinGrantRow, "expires_at">,
  event: Pick<BigEventRow, "ends_at">
): number {
  const end = checkinAccessEnd(event);
  const own = grant.expires_at ? Date.parse(grant.expires_at) : null;
  return own === null ? end : Math.min(own, end);
}

export function checkinGrantStatus(
  grant: Pick<BigEventCheckinGrantRow, "expires_at" | "revoked_at">,
  event: Pick<BigEventRow, "ends_at">,
  now: Date
): CheckinGrantStatus {
  if (grant.revoked_at) {
    return "revoked";
  }
  const own = grant.expires_at ? Date.parse(grant.expires_at) : null;
  const time = now.getTime();
  if ((own !== null && own <= time) || time > checkinAccessEnd(event)) {
    return "expired";
  }
  return "active";
}
