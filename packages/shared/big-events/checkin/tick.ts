import "server-only";

/**
 * A manual tick or undo from a bus list (spec D10: "No pass", undo a
 * mistaken tick). Only a change is stored (K1): a tick on someone on board,
 * or an undo on someone who isn't, writes nothing.
 */

import { ID, type TablesDB } from "@repo/api";
import { BIG_EVENT_TABLES, type GroupLeg } from "../tables";
import type { BigEventRow } from "../types";
import {
  type BusListPerson,
  busCounts,
  findPerson,
  isSeatedOn,
  legStates,
  loadBus,
  toListPerson,
} from "./bus-list";
import { type CheckinState, NOT_CHECKED_IN } from "./state";

const DB = "app";

/**
 * Checks `participantId` in on `busId` for `leg` by hand, or undoes their
 * check-in on that leg. Only people seated on that bus and leg (own-campus
 * rule) can be ticked. Callers decide who may tick on this bus; a bus that
 * isn't on the big event throws `BusNotFoundError`.
 */
export async function tick(input: {
  busId: string;
  byUserId: string;
  db: TablesDB;
  event: BigEventRow;
  leg: GroupLeg;
  now: Date;
  participantId: string;
  undo: boolean;
}): Promise<
  | { onBoard: number; person: BusListPerson; total: number }
  | { error: "not_on_bus" }
> {
  const { db, event, leg, now, undo } = input;
  const bus = await loadBus(db, event, input.busId);
  const person = await findPerson(db, event, "$id", input.participantId);
  if (!(person && (await isSeatedOn(db, event, bus, leg, person)))) {
    return { error: "not_on_bus" };
  }

  let state: CheckinState =
    (await legStates(db, event, leg, [person.$id])).get(person.$id) ??
    NOT_CHECKED_IN;
  // An undo changes someone on board; a tick someone who isn't.
  if (undo === state.checkedIn) {
    const at = now.toISOString();
    await db.createRow(DB, BIG_EVENT_TABLES.checkins, ID.unique(), {
      action: undo ? "undo" : "check_in",
      at,
      big_event_id: event.$id,
      by_user_id: input.byUserId,
      group_id: bus.$id,
      leg,
      method: "manual",
      participant_id: person.$id,
    });
    state = undo ? NOT_CHECKED_IN : { at, checkedIn: true, method: "manual" };
  }

  const [counts, out] = await Promise.all([
    busCounts(db, event, bus, leg),
    leg === "home" ? legStates(db, event, "out", [person.$id]) : null,
  ]);
  return {
    ...counts,
    person: toListPerson(
      person,
      state,
      Boolean(out?.get(person.$id)?.checkedIn)
    ),
  };
}
