/**
 * Check-in state from the append-only log (plan K1): a person's state on a
 * leg is their latest row for that leg. Pure, so the api, the admin and the
 * tests share one rule.
 */

import type { CheckinMethod } from "../tables";
import type { BigEventCheckinRow } from "../types";

export type StateRow = Pick<BigEventCheckinRow, "action" | "at" | "$id"> &
  Partial<Pick<BigEventCheckinRow, "method">>;

export interface CheckinState {
  /** When they were checked in, while they are. */
  at: string | null;
  checkedIn: boolean;
  method: CheckinMethod | null;
}

export const NOT_CHECKED_IN: CheckinState = {
  at: null,
  checkedIn: false,
  method: null,
};

/** Later `at` wins; on the same instant the later id (ids grow over time). */
function isLater(a: StateRow, b: StateRow): boolean {
  const diff = Date.parse(a.at) - Date.parse(b.at);
  return diff === 0 ? a.$id > b.$id : diff > 0;
}

/** The latest row wins; ties by `$id`. */
export function stateOf(rows: StateRow[]): CheckinState {
  let latest: StateRow | undefined;
  for (const row of rows) {
    if (!latest || isLater(row, latest)) {
      latest = row;
    }
  }
  if (latest?.action !== "check_in") {
    return NOT_CHECKED_IN;
  }
  return { at: latest.at, checkedIn: true, method: latest.method ?? null };
}

/** Each person's state, from their rows on one leg. */
export function statesByPerson(
  rows: (StateRow & Pick<BigEventCheckinRow, "participant_id">)[]
): Map<string, CheckinState> {
  const byPerson = new Map<string, StateRow[]>();
  for (const row of rows) {
    const own = byPerson.get(row.participant_id);
    if (own) {
      own.push(row);
    } else {
      byPerson.set(row.participant_id, [row]);
    }
  }
  return new Map(
    [...byPerson].map(([participantId, own]) => [participantId, stateOf(own)])
  );
}

/** "First Last", trimmed; just the first name when there is no last name. */
export function personName(first: string, last: string | null): string {
  return [first, last]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" ");
}

/** Names in the reader's language order (Æ, Ø and Å last in Norwegian). */
export function compareNames(
  a: string,
  b: string,
  locale: "no" | "en" = "no"
): number {
  return a.localeCompare(b, locale === "no" ? "nb" : "en");
}
