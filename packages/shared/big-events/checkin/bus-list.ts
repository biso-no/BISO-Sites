import "server-only";

/**
 * One bus's list on one leg (plan K5), and the loaders the scan and the tick
 * share. A seat counts only on a bus of the participant's own campus (null
 * equals null, as `varsFor`). Helpers see names, ticket phones and
 * check-in state of the people on the bus, nothing else (K3).
 */

import { type Models, Query, type TablesDB } from "@repo/api";
import { listAll } from "../messages/load";
import { BIG_EVENT_TABLES, type CheckinMethod, type GroupLeg } from "../tables";
import type {
  BigEventCheckinRow,
  BigEventGroupMemberRow,
  BigEventGroupRow,
  BigEventRow,
} from "../types";
import { rowsWhereIn } from "../view/places";
import {
  type CheckinState,
  compareNames,
  NOT_CHECKED_IN,
  personName,
  statesByPerson,
} from "./state";

export interface BusListPerson {
  /** When they were checked in on this leg, while they are. */
  at: string | null;
  checkedIn: boolean;
  method: CheckinMethod | null;
  name: string;
  participantId: string;
  /** The ticket phone, for tap-to-call. */
  phone: string | null;
  /** Home leg only: checked in on the way out (on any bus). */
  rodeOut: boolean;
}

export interface BusList {
  bus: { departsAt: string | null; id: string; leg: GroupLeg; name: string };
  onBoard: number;
  people: BusListPerson[];
  total: number;
}

/** The columns read about a person on a bus (K3). */
export interface SeatedPerson extends Models.Row {
  campus_id: string | null;
  first_name: string;
  last_name: string | null;
  phone: string | null;
}

/** The bus is not a bus of this big event; the api answers 404. */
export class BusNotFoundError extends Error {
  constructor() {
    super("The bus is not on this big event.");
    this.name = "BusNotFoundError";
  }
}

const DB = "app";
const T = BIG_EVENT_TABLES;
export const PERSON_COLUMNS = [
  "$id",
  "campus_id",
  "first_name",
  "last_name",
  "phone",
];

export const sameCampus = (a: string | null, b: string | null): boolean =>
  (a ?? null) === (b ?? null);

const unique = (values: string[]) => [...new Set(values)];

/** The bus `busId` of `event`, or `BusNotFoundError`. */
export async function loadBus(
  db: TablesDB,
  event: BigEventRow,
  busId: string
): Promise<BigEventGroupRow> {
  const { rows } = await db.listRows<BigEventGroupRow>(DB, T.groups, [
    Query.equal("$id", [busId]),
    Query.equal("big_event_id", event.$id),
    Query.equal("kind", ["bus"]),
    Query.limit(1),
  ]);
  const bus = rows[0];
  if (!bus) {
    throw new BusNotFoundError();
  }
  return bus;
}

/** A participant of `event` by id or account, with the columns helpers see. */
export async function findPerson(
  db: TablesDB,
  event: BigEventRow,
  by: "$id" | "user_id",
  value: string
): Promise<SeatedPerson | undefined> {
  const { rows } = await db.listRows<SeatedPerson>(DB, T.participants, [
    Query.equal("big_event_id", event.$id),
    Query.equal(by, [value]),
    Query.select(PERSON_COLUMNS),
    Query.limit(1),
  ]);
  return rows[0];
}

/** Whether `person` has a seat on `bus` for `leg` that counts. */
export async function isSeatedOn(
  db: TablesDB,
  event: BigEventRow,
  bus: BigEventGroupRow,
  leg: GroupLeg,
  person: Pick<SeatedPerson, "$id" | "campus_id">
): Promise<boolean> {
  if (!sameCampus(person.campus_id, bus.campus_id)) {
    return false;
  }
  const { rows } = await db.listRows<BigEventGroupMemberRow>(
    DB,
    T.groupMembers,
    [
      Query.equal("group_id", bus.$id),
      Query.equal("participant_id", person.$id),
      Query.equal("leg", [leg]),
      Query.equal("big_event_id", event.$id),
      Query.limit(1),
    ]
  );
  return rows.length > 0;
}

/** The people seated on `bus` for `leg`, of the bus's own campus. */
export async function seatedOn(
  db: TablesDB,
  event: BigEventRow,
  bus: BigEventGroupRow,
  leg: GroupLeg
): Promise<SeatedPerson[]> {
  const byEvent = Query.equal("big_event_id", event.$id);
  const members = await listAll<BigEventGroupMemberRow>(db, T.groupMembers, [
    Query.equal("group_id", bus.$id),
    Query.equal("leg", [leg]),
    byEvent,
  ]);
  const people = await rowsWhereIn<SeatedPerson>(
    db,
    T.participants,
    "$id",
    unique(members.map((member) => member.participant_id)),
    [byEvent, Query.select(PERSON_COLUMNS)]
  );
  return people.filter((person) => sameCampus(person.campus_id, bus.campus_id));
}

/** Each of `participantIds`' state on `leg`, on any bus. */
export async function legStates(
  db: TablesDB,
  event: BigEventRow,
  leg: GroupLeg,
  participantIds: string[]
): Promise<Map<string, CheckinState>> {
  const rows = await rowsWhereIn<BigEventCheckinRow>(
    db,
    T.checkins,
    "participant_id",
    unique(participantIds),
    [Query.equal("big_event_id", event.$id), Query.equal("leg", [leg])]
  );
  return statesByPerson(rows);
}

/** "47 of 50 on board": the people seated on the bus, and how many are on. */
export async function busCounts(
  db: TablesDB,
  event: BigEventRow,
  bus: BigEventGroupRow,
  leg: GroupLeg
): Promise<{ onBoard: number; total: number }> {
  const people = await seatedOn(db, event, bus, leg);
  const states = await legStates(
    db,
    event,
    leg,
    people.map((person) => person.$id)
  );
  return {
    onBoard: people.filter((person) => states.get(person.$id)?.checkedIn)
      .length,
    total: people.length,
  };
}

export function toListPerson(
  person: SeatedPerson,
  state: CheckinState | undefined,
  rodeOut: boolean
): BusListPerson {
  const { at, checkedIn, method } = state ?? NOT_CHECKED_IN;
  return {
    at,
    checkedIn,
    method,
    name: personName(person.first_name, person.last_name),
    participantId: person.$id,
    phone: person.phone,
    rodeOut,
  };
}

/**
 * The bus's list on `leg`: the people not on board first, then by name. On
 * the way home `rodeOut` flags people checked in on the way out.
 */
export async function busList(input: {
  busId: string;
  db: TablesDB;
  event: BigEventRow;
  leg: GroupLeg;
  locale: "no" | "en";
}): Promise<BusList> {
  const { db, event, leg, locale } = input;
  const bus = await loadBus(db, event, input.busId);
  const seated = await seatedOn(db, event, bus, leg);
  const ids = seated.map((person) => person.$id);
  const [states, outStates] = await Promise.all([
    legStates(db, event, leg, ids),
    leg === "home"
      ? legStates(db, event, "out", ids)
      : new Map<string, CheckinState>(),
  ]);
  const people = seated
    .map((person) =>
      toListPerson(
        person,
        states.get(person.$id),
        Boolean(outStates.get(person.$id)?.checkedIn)
      )
    )
    .sort(
      (a, b) =>
        Number(a.checkedIn) - Number(b.checkedIn) ||
        compareNames(a.name, b.name, locale)
    );
  return {
    bus: {
      departsAt: leg === "out" ? bus.out_departs_at : bus.home_departs_at,
      id: bus.$id,
      leg,
      name: bus.name,
    },
    onBoard: people.filter((person) => person.checkedIn).length,
    people,
    total: people.length,
  };
}
