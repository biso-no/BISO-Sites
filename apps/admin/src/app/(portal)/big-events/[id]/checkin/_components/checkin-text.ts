import type { GroupLeg } from "@repo/shared/big-events/tables";
import {
  formatOsloTime,
  receiptDateInOslo,
  todayInOslo,
} from "@repo/shared/utils/oslo-time";
import type { CheckinGrantView } from "@/lib/big-events/checkin/grants";
import {
  formatOsloShortDay,
  joinOsloDateTime,
  splitOsloDateTime,
} from "@/lib/big-events/dates";

/**
 * The Check-in tab's pure pieces: which leg the board opens on, the end
 * date fields, and the refusals as copy keys. Every time is Oslo time.
 * Client-safe.
 */

/** `28 Jan 18:00` / `28. jan. 18:00`. */
export function osloWhen(iso: string, locale: string): string {
  return `${formatOsloShortDay(iso, locale)} ${formatOsloTime(iso) ?? ""}`.trim();
}

/**
 * Home from the Oslo day of the first home departure (or the big event's
 * last day when no bus has one), Out before it.
 */
export function defaultBoardLeg(
  homeDepartures: (string | null)[],
  endsAt: string,
  now: Date
): GroupLeg {
  const days = homeDepartures
    .map((iso) => receiptDateInOslo(iso))
    .filter((day): day is string => day !== null)
    .sort();
  const homeDay = days[0] ?? receiptDateInOslo(endsAt);
  return homeDay !== null && todayInOslo(now) >= homeDay ? "home" : "out";
}

export interface EndFields {
  /** Oslo date, `YYYY-MM-DD`. */
  date: string;
  /** Oslo time, `HH:mm`. */
  time: string;
}

export function endFieldsFrom(iso: string): EndFields {
  return splitOsloDateTime(iso);
}

/**
 * What the form sends as the end: null while it still shows the default (so
 * the server's default applies), the instant otherwise, or undefined when
 * it is missing or not in the future.
 */
export function expiresAtFrom(
  fields: EndFields,
  defaultIso: string,
  now: Date
): string | null | undefined {
  const untouched = endFieldsFrom(defaultIso);
  if (fields.date === untouched.date && fields.time === untouched.time) {
    return null;
  }
  const iso = joinOsloDateTime(fields.date, fields.time);
  return iso && Date.parse(iso) > now.getTime() ? iso : undefined;
}

/**
 * A grant's buses as one line: "All buses", or the names the caller sees
 * and how many buses of other campuses.
 */
export function grantBusesText(
  grant: Pick<CheckinGrantView, "allBuses" | "buses" | "otherCampusBuses">,
  words: { allBuses: string; otherCampus: (count: number) => string }
): string {
  if (grant.allBuses) {
    return words.allBuses;
  }
  const names = grant.buses.map((bus) => bus.name);
  if (grant.otherCampusBuses > 0) {
    names.push(words.otherCampus(grant.otherCampusBuses));
  }
  return names.join(", ");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The same check the server makes. */
export function isEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

export type CheckinActionKind = "invite" | "resend" | "revoke" | "tick";

export type RefusalKey =
  | "ended"
  | "failed"
  | "grant.no_access"
  | "grant.not_found"
  | "invite.invalid"
  | "invite.no_access"
  | "invite.not_found"
  | "resend.invalid"
  | "tick.invalid"
  | "tick.no_access"
  | "tick.not_found"
  | "tick.not_on_bus";

const TICK_ERRORS = [
  "invalid",
  "no_access",
  "not_found",
  "not_on_bus",
] as const;
const INVITE_ERRORS = ["invalid", "no_access", "not_found"] as const;
const GRANT_ERRORS = ["no_access", "not_found"] as const;

function isOneOf<T extends string>(
  value: unknown,
  options: readonly T[]
): value is T {
  return options.includes(value as T);
}

/** A refusal code from the check-in actions, as its key under `refusals`. */
export function refusalKey(
  action: CheckinActionKind,
  error: unknown
): RefusalKey {
  if (action === "tick") {
    return isOneOf(error, TICK_ERRORS) ? `tick.${error}` : "failed";
  }
  if (error === "ended" && (action === "invite" || action === "resend")) {
    return "ended";
  }
  if (action === "invite") {
    return isOneOf(error, INVITE_ERRORS) ? `invite.${error}` : "failed";
  }
  if (isOneOf(error, GRANT_ERRORS)) {
    return `grant.${error}`;
  }
  return action === "resend" && error === "invalid"
    ? "resend.invalid"
    : "failed";
}
