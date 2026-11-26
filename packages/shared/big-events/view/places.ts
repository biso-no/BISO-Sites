import "server-only";

/**
 * Where a participant sits in a big event (ruling R6): their bus seats, room
 * and buddy, team and other groups, and the names of the people they share a
 * room or buddy group with. Other people's rows are read for their names
 * only (C5).
 */

import { type Models, Query, type TablesDB } from "@repo/api";
import { listAll } from "../messages/load";
import { BIG_EVENT_TABLES, type GroupLeg } from "../tables";
import type {
  BigEventGroupMemberRow,
  BigEventGroupRow,
  BigEventParticipantRow,
  BigEventRow,
} from "../types";
import { present } from "./assemble";

const DB = "app";
const T = BIG_EVENT_TABLES;
/** Appwrite refuses an `equal` query with more values than this. */
const MAX_QUERY_VALUES = 100;
const SOCIAL_ORDER = { buddy: 0, other: 2, team: 1 } as const;

type SocialKind = keyof typeof SOCIAL_ORDER;

export interface Places {
  room: BigEventGroupRow | null;
  /** Bus seats per leg, on buses of the participant's own campus. */
  seats: Partial<Record<GroupLeg, BigEventGroupRow>>;
  /** Buddy, team and other groups, in that order. */
  social: { id: string; kind: SocialKind; name: string }[];
}

interface NameRow extends Models.Row {
  first_name: string;
  last_name: string | null;
}

const NO_PLACES: Places = { room: null, seats: {}, social: [] };

const unique = (values: string[]) => [...new Set(values)];
const sameCampus = (a: string | null, b: string | null) =>
  (a ?? null) === (b ?? null);
const isSocial = (kind: string): kind is SocialKind => kind in SOCIAL_ORDER;

/** Buses show once the lists are published and Travel is on (C5). */
export const busesShown = (event: BigEventRow): boolean =>
  Boolean(event.bus_lists_published_at) && event.travel_enabled === true;

/** Every row whose `field` is one of `values`, in chunks Appwrite accepts. */
export async function rowsWhereIn<R extends Models.Row>(
  db: TablesDB,
  table: string,
  field: string,
  values: string[],
  queries: string[]
): Promise<R[]> {
  const rows: R[] = [];
  for (let start = 0; start < values.length; start += MAX_QUERY_VALUES) {
    const chunk = values.slice(start, start + MAX_QUERY_VALUES);
    rows.push(
      ...(await listAll<R>(db, table, [Query.equal(field, chunk), ...queries]))
    );
  }
  return rows;
}

/**
 * A seat is a place with a leg on a bus of the participant's own campus
 * (null equals null, as `varsFor`); the room and the other groups are
 * places without a leg.
 */
export async function loadPlaces(
  db: TablesDB,
  event: BigEventRow,
  person: Pick<BigEventParticipantRow, "$id" | "campus_id">
): Promise<Places> {
  const byEvent = Query.equal("big_event_id", event.$id);
  const members = await listAll<BigEventGroupMemberRow>(db, T.groupMembers, [
    Query.equal("participant_id", person.$id),
    byEvent,
  ]);
  const groupIds = unique(members.map((member) => member.group_id));
  const groups = new Map(
    (
      await rowsWhereIn<BigEventGroupRow>(db, T.groups, "$id", groupIds, [
        byEvent,
      ])
    ).map((group) => [group.$id, group])
  );
  const places: Places = { room: null, seats: {}, social: [] };
  for (const member of members) {
    const group = groups.get(member.group_id);
    if (!group) {
      continue;
    }
    if (member.leg) {
      if (
        group.kind === "bus" &&
        sameCampus(group.campus_id, person.campus_id)
      ) {
        places.seats[member.leg] ??= group;
      }
    } else if (group.kind === "room") {
      places.room ??= group;
    } else if (
      isSocial(group.kind) &&
      !places.social.some((s) => s.id === group.$id)
    ) {
      places.social.push({ id: group.$id, kind: group.kind, name: group.name });
    }
  }
  places.social.sort(
    (a, b) =>
      SOCIAL_ORDER[a.kind] - SOCIAL_ORDER[b.kind] ||
      a.name.localeCompare(b.name)
  );
  return places;
}

/**
 * Admin's "someone on Bus 2": the bus out, and home when it has a home
 * departure. A bus of another campus than `campusId` gives nothing.
 */
export async function previewPlaces(
  db: TablesDB,
  event: BigEventRow,
  preview: { busId: string; campusId: string | null }
): Promise<Places> {
  const { rows } = await db.listRows<BigEventGroupRow>(DB, T.groups, [
    Query.equal("$id", [preview.busId]),
    Query.equal("big_event_id", event.$id),
    Query.equal("kind", ["bus"]),
    Query.limit(1),
  ]);
  const bus = rows[0];
  if (!(bus && sameCampus(bus.campus_id, preview.campusId))) {
    return NO_PLACES;
  }
  return {
    ...NO_PLACES,
    seats: bus.home_departs_at ? { home: bus, out: bus } : { out: bus },
  };
}

/**
 * "First Last" of the others in each of `groupIds`, by group id, sorted.
 * Reads only the names of those people (C5).
 */
export async function otherNames(
  db: TablesDB,
  event: BigEventRow,
  groupIds: string[],
  myId: string
): Promise<Map<string, string[]>> {
  const byEvent = Query.equal("big_event_id", event.$id);
  const members = (
    await rowsWhereIn<BigEventGroupMemberRow>(
      db,
      T.groupMembers,
      "group_id",
      groupIds,
      [byEvent, Query.isNull("leg")]
    )
  ).filter((member) => member.participant_id !== myId);
  const people = await rowsWhereIn<NameRow>(
    db,
    T.participants,
    "$id",
    unique(members.map((member) => member.participant_id)),
    [byEvent, Query.select(["$id", "first_name", "last_name"])]
  );
  const names = new Map(
    people.map((p) => [
      p.$id,
      [p.first_name, p.last_name].map(present).filter(Boolean).join(" "),
    ])
  );
  const byGroup = new Map<string, string[]>();
  for (const member of members) {
    const name = names.get(member.participant_id);
    if (name) {
      byGroup.set(member.group_id, [
        ...(byGroup.get(member.group_id) ?? []),
        name,
      ]);
    }
  }
  for (const list of byGroup.values()) {
    list.sort((a, b) => a.localeCompare(b));
  }
  return byGroup;
}
