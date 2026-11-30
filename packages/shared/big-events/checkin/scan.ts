import "server-only";

/**
 * The answer to a member-pass scan at the bus door (plan K4, spec D10).
 * Only a scan that checks someone in is stored (K1); every answer carries
 * the bus's fresh count.
 */

import { ID, type TablesDB } from "@repo/api";
import { verifyMemberPassCode } from "../../utils/member-pass";
import { BIG_EVENT_TABLES, type GroupLeg } from "../tables";
import type { BigEventGroupRow, BigEventRow } from "../types";
import { loadPlaces } from "../view/places";
import {
  busCounts,
  findPerson,
  isSeatedOn,
  legStates,
  loadBus,
} from "./bus-list";
import { personName } from "./state";

export type ScanResult =
  | "ok"
  | "already"
  | "wrong_bus"
  | "not_on_list"
  | "no_bus"
  | "invalid_pass"
  | "expired_pass";

export interface ScanAnswer {
  /** When they were checked in: now, or earlier when already on board. */
  at?: string;
  /** The bus they are seated on, when it's another one. */
  busName?: string;
  /** "First Last", when the person is known. */
  name?: string;
  onBoard: number;
  result: ScanResult;
  total: number;
}

type Outcome = Omit<ScanAnswer, "onBoard" | "total">;

const DB = "app";
const T = BIG_EVENT_TABLES;

async function outcome(input: {
  bus: BigEventGroupRow;
  byUserId: string;
  code: string;
  db: TablesDB;
  event: BigEventRow;
  leg: GroupLeg;
  now: Date;
  secret: string;
}): Promise<Outcome> {
  const { bus, db, event, leg, now } = input;
  const pass = verifyMemberPassCode(input.code, input.secret, now);
  if (!pass.ok) {
    return {
      result:
        pass.reason === "stale" || pass.reason === "expired"
          ? "expired_pass"
          : "invalid_pass",
    };
  }
  const person = await findPerson(db, event, "user_id", pass.userId);
  if (!person) {
    return { result: "not_on_list" };
  }
  const name = personName(person.first_name, person.last_name);
  if (!(await isSeatedOn(db, event, bus, leg, person))) {
    // Where they do ride, by the trip view's rule (`loadPlaces`).
    const seat = (await loadPlaces(db, event, person)).seats[leg];
    return seat
      ? { busName: seat.name, name, result: "wrong_bus" }
      : { name, result: "no_bus" };
  }
  const state = (await legStates(db, event, leg, [person.$id])).get(person.$id);
  if (state?.checkedIn && state.at) {
    return { at: state.at, name, result: "already" };
  }
  const at = now.toISOString();
  await db.createRow(DB, T.checkins, ID.unique(), {
    action: "check_in",
    at,
    big_event_id: event.$id,
    by_user_id: input.byUserId,
    group_id: bus.$id,
    leg,
    method: "scan",
    participant_id: person.$id,
  });
  return { at, name, result: "ok" };
}

/**
 * Checks the pass holder in on `busId` for `leg` when that is their seat
 * and they are not on board yet. Callers decide who may scan this bus
 * (`maySeeBus`); a bus that isn't on the big event throws
 * `BusNotFoundError`.
 */
export async function scanForBus(input: {
  busId: string;
  byUserId: string;
  code: string;
  db: TablesDB;
  event: BigEventRow;
  leg: GroupLeg;
  now: Date;
  secret: string;
}): Promise<ScanAnswer> {
  const bus = await loadBus(input.db, input.event, input.busId);
  const answer = await outcome({ ...input, bus });
  return {
    ...answer,
    ...(await busCounts(input.db, input.event, bus, input.leg)),
  };
}
