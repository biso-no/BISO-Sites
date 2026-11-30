import "server-only";

/**
 * The organizers' live board (plan K7, spec D10): every bus and leg with
 * "47/50" and who is missing, with their ticket phone. Callers pick the
 * buses (the admin through its own access helpers, ruling R1).
 */

import { Query, type TablesDB } from "@repo/api";
import { listAll } from "../messages/load";
import { BIG_EVENT_TABLES, type CheckinMethod, type GroupLeg } from "../tables";
import type {
  BigEventCheckinRow,
  BigEventGroupMemberRow,
  BigEventGroupRow,
  BigEventRow,
} from "../types";
import { rowsWhereIn } from "../view/places";
import { PERSON_COLUMNS, type SeatedPerson, sameCampus } from "./bus-list";
import {
  type CheckinState,
  compareNames,
  personName,
  statesByPerson,
} from "./state";

export interface BoardLeg {
  /**
   * The people not on board yet: on the way home those who rode out first
   * (plan K5), then by name.
   */
  missing: {
    name: string;
    participantId: string;
    phone: string | null;
    /** Home leg only: checked in on the way out, on any bus. */
    rodeOut: boolean;
  }[];
  onBoard: number;
  /** The people on board, by name, so an organizer can undo (ruling R8). */
  onBoardPeople: {
    at: string | null;
    method: CheckinMethod | null;
    name: string;
    participantId: string;
  }[];
  total: number;
}

export interface BoardBus {
  campusId: string | null;
  id: string;
  legs: Record<GroupLeg, BoardLeg>;
  name: string;
}

const T = BIG_EVENT_TABLES;

const unique = (values: string[]) => [...new Set(values)];

function boardLeg(
  bus: BigEventGroupRow,
  seated: string[],
  people: Map<string, SeatedPerson>,
  states: Map<string, CheckinState>,
  /** The way-out states on the home leg; none on the way out. */
  outStates: Map<string, CheckinState> | null
): BoardLeg {
  const counted = unique(seated).flatMap((id) => {
    const person = people.get(id);
    return person && sameCampus(person.campus_id, bus.campus_id)
      ? [person]
      : [];
  });
  const byName = (a: { name: string }, b: { name: string }) =>
    compareNames(a.name, b.name);
  const missing = counted
    .filter((person) => !states.get(person.$id)?.checkedIn)
    .map((person) => ({
      name: personName(person.first_name, person.last_name),
      participantId: person.$id,
      phone: person.phone,
      rodeOut: Boolean(outStates?.get(person.$id)?.checkedIn),
    }))
    .sort((a, b) => Number(b.rodeOut) - Number(a.rodeOut) || byName(a, b));
  const onBoardPeople = counted
    .flatMap((person) => {
      const state = states.get(person.$id);
      return state?.checkedIn ? [{ person, state }] : [];
    })
    .map(({ person, state }) => ({
      at: state.at,
      method: state.method,
      name: personName(person.first_name, person.last_name),
      participantId: person.$id,
    }))
    .sort(byName);
  return {
    missing,
    onBoard: onBoardPeople.length,
    onBoardPeople,
    total: counted.length,
  };
}

/**
 * The board for `busIds` (or every bus of the big event), buses by name.
 * Seats count by the own-campus rule; ids that aren't buses of the big
 * event are left out.
 */
export async function checkinBoard(input: {
  busIds: string[] | "all";
  db: TablesDB;
  event: BigEventRow;
}): Promise<{ buses: BoardBus[] }> {
  const { busIds, db, event } = input;
  const byEvent = Query.equal("big_event_id", event.$id);
  const buses = (
    await listAll<BigEventGroupRow>(db, T.groups, [
      byEvent,
      Query.equal("kind", ["bus"]),
    ])
  )
    .filter((bus) => busIds === "all" || busIds.includes(bus.$id))
    .sort((a, b) => a.name.localeCompare(b.name, "nb", { numeric: true }));
  if (buses.length === 0) {
    return { buses: [] };
  }

  const members = (
    await rowsWhereIn<BigEventGroupMemberRow>(
      db,
      T.groupMembers,
      "group_id",
      buses.map((bus) => bus.$id),
      [byEvent]
    )
  ).filter((member) => member.leg !== null);
  const seatedIds = unique(members.map((member) => member.participant_id));
  const [people, checkins] = await Promise.all([
    rowsWhereIn<SeatedPerson>(db, T.participants, "$id", seatedIds, [
      byEvent,
      Query.select(PERSON_COLUMNS),
    ]),
    rowsWhereIn<BigEventCheckinRow>(
      db,
      T.checkins,
      "participant_id",
      seatedIds,
      [byEvent]
    ),
  ]);
  const byId = new Map(people.map((person) => [person.$id, person]));
  const onLeg = (leg: GroupLeg) =>
    statesByPerson(checkins.filter((row) => row.leg === leg));
  const states = { home: onLeg("home"), out: onLeg("out") };
  const seatsOf = (bus: BigEventGroupRow, leg: GroupLeg) =>
    members
      .filter((member) => member.group_id === bus.$id && member.leg === leg)
      .map((member) => member.participant_id);

  return {
    buses: buses.map((bus) => ({
      campusId: bus.campus_id,
      id: bus.$id,
      legs: {
        home: boardLeg(
          bus,
          seatsOf(bus, "home"),
          byId,
          states.home,
          states.out
        ),
        out: boardLeg(bus, seatsOf(bus, "out"), byId, states.out, null),
      },
      name: bus.name,
    })),
  };
}
