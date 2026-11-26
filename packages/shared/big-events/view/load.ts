import "server-only";

/**
 * One participant's trip view (Stage 4 C4–C7) for the web trip page, the
 * app's api and the admin preview. What a participant sees about others
 * (C5): the names of roommates and buddy-group members, the bus contact and
 * the organizer contacts, and nothing else. Other people's rows are read
 * for their names only (`places.ts`).
 */

import { type Models, Query, type TablesDB } from "@repo/api";
import { listAll } from "../messages/load";
import { parseStoredVars } from "../messages/plan";
import { BIG_EVENT_TABLES } from "../tables";
import type {
  BigEventContentRow,
  BigEventMessageRecipientRow,
  BigEventMessageRow,
  BigEventParticipantRow,
  BigEventRow,
} from "../types";
import {
  busView,
  contentViews,
  eventView,
  hasTravel,
  present,
  updateView,
} from "./assemble";
import { eventPhase, type Phase, type PhaseInfo } from "./phase";
import {
  busesShown,
  loadPlaces,
  otherNames,
  previewPlaces,
  rowsWhereIn,
} from "./places";
import { programmeMoment } from "./programme";
import { type ParticipantView, pickText } from "./types";

type Locale = "no" | "en";

/** Admin's "someone on Bus 2": no name, no room, that bus both ways. */
export interface PreviewParticipant {
  busId: string;
  campusId: string | null;
  kind: "bus";
}

/** `travel` picks the words when there is no view (ruling R25). */
export type MyViewResult =
  | { status: "ok"; view: ParticipantView }
  | { status: "not_found" }
  | { status: "not_participant"; eventName: string; travel: boolean }
  | { status: "over"; eventName: string; travel: boolean };

export interface MyBigEvent {
  daysToGo: number | null;
  endsAt: string;
  name: string;
  phase: Phase;
  slug: string;
  startsAt: string;
}

interface PlaceRow extends Models.Row {
  big_event_id: string;
  campus_id: string | null;
}

const DB = "app";
const T = BIG_EVENT_TABLES;
const MAX_UPDATES = 50;
/** A roommate or buddy the viewer may not see by name (ruling R21). */
const UNNAMED: Record<Locale, string> = {
  en: "Someone from another campus",
  no: "En fra en annen campus",
};

const isPreview = (
  who: BigEventParticipantRow | PreviewParticipant
): who is PreviewParticipant => "busId" in who;

/**
 * The messages sent to me (C6): my recipient rows joined with sent
 * messages, newest first, at most 50. Pinned Important ones come first
 * until the big event ends (spec D6).
 */
async function loadUpdates(
  db: TablesDB,
  event: BigEventRow,
  participantId: string,
  locale: Locale,
  now: Date
): Promise<ParticipantView["updates"]> {
  const byEvent = Query.equal("big_event_id", event.$id);
  const received = await listAll<BigEventMessageRecipientRow>(
    db,
    T.messageRecipients,
    [
      byEvent,
      Query.equal("participant_id", participantId),
      Query.select(["$id", "message_id", "vars"]),
    ]
  );
  const varsOf = new Map(received.map((row) => [row.message_id, row.vars]));
  const messages = await rowsWhereIn<BigEventMessageRow>(
    db,
    T.messages,
    "$id",
    [...varsOf.keys()],
    [byEvent, Query.equal("status", ["sent"])]
  );
  const pinsFirst = now.getTime() <= Date.parse(event.ends_at);
  const rank = (m: BigEventMessageRow) =>
    pinsFirst && m.important && m.pinned ? 0 : 1;
  const sentAt = (m: BigEventMessageRow) =>
    Date.parse(m.sent_at ?? m.$updatedAt);
  return messages
    .sort(
      (a, b) =>
        rank(a) - rank(b) || sentAt(b) - sentAt(a) || a.$id.localeCompare(b.$id)
    )
    .slice(0, MAX_UPDATES)
    .map((m) =>
      updateView(m, parseStoredVars(varsOf.get(m.$id) ?? null), locale)
    );
}

/**
 * The trip as one participant (or a preview) sees it. Callers decide who may
 * see it; draft and archived big events are refused by `loadMyView`, not
 * here, so the admin can preview them. `nameCampuses` is for the admin
 * preview only: roommates and buddies from other campuses are then shown
 * as "Someone from another campus", so a campus admin never reads their
 * names (ruling R21). Students' own views leave it out.
 */
export async function loadParticipantView(input: {
  db: TablesDB;
  event: BigEventRow;
  locale: Locale;
  nameCampuses?: readonly (string | null)[];
  now: Date;
  participant: BigEventParticipantRow | PreviewParticipant;
}): Promise<ParticipantView> {
  const { db, event, locale, nameCampuses, now, participant } = input;
  const person = isPreview(participant) ? null : participant;
  if (person && person.big_event_id !== event.$id) {
    throw new Error("The participant is not on this big event.");
  }
  const [places, rows, updates] = await Promise.all([
    isPreview(participant)
      ? previewPlaces(db, event, participant)
      : loadPlaces(db, event, participant),
    listAll<BigEventContentRow>(db, T.content, [
      Query.equal("big_event_id", event.$id),
    ]),
    person ? loadUpdates(db, event, person.$id, locale, now) : [],
  ]);
  // Names are read for my room and buddy groups only (C5).
  const named = [
    ...(places.room ? [places.room.$id] : []),
    ...places.social.filter((g) => g.kind === "buddy").map((g) => g.id),
  ];
  const only = nameCampuses
    ? { campuses: nameCampuses, label: UNNAMED[locale] }
    : undefined;
  const names =
    person && named.length > 0
      ? await otherNames(db, event, named, person.$id, only)
      : new Map<string, string[]>();

  const shown = busesShown(event);
  const out =
    shown && places.seats.out ? busView(places.seats.out, "out") : null;
  const home =
    shown && places.seats.home ? busView(places.seats.home, "home") : null;
  const content = contentViews(rows, event, person, locale);

  return {
    ...content,
    buses: { home, out, published: shown },
    event: eventView(event, locale),
    groups: places.social.map((group) => ({
      kind: group.kind,
      members: group.kind === "buddy" ? (names.get(group.id) ?? []) : [],
      name: group.name,
    })),
    me: {
      connected: Boolean(person?.user_id),
      firstName: person?.first_name ?? "",
      membershipValid: person?.membership_valid ?? null,
    },
    moment: programmeMoment(content.programme, now),
    phase: eventPhase({
      endsAt: event.ends_at,
      homeDepartsAt: home?.departsAt ?? null,
      now,
      startsAt: event.starts_at,
    }),
    room: places.room
      ? {
          name: places.room.name,
          number: present(places.room.room_number),
          roommates: names.get(places.room.$id) ?? [],
        }
      : null,
    updates,
  };
}

/**
 * My trip by slug: published big events only, as the participant whose
 * account is `userId` (index [big_event_id, user_id]). After the 7 days
 * that follow the end, the trip is over for everyone.
 */
export async function loadMyView(input: {
  db: TablesDB;
  locale: Locale;
  now: Date;
  slug: string;
  userId: string;
}): Promise<MyViewResult> {
  const { db, locale, now, slug, userId } = input;
  const { rows: events } = await db.listRows<BigEventRow>(DB, T.events, [
    Query.equal("slug", slug),
    Query.limit(1),
  ]);
  const event = events[0];
  if (!event || event.status !== "published") {
    return { status: "not_found" };
  }
  const eventName = pickText(event.name_no, event.name_en, locale);
  const travel = hasTravel(event);
  const { phase } = eventPhase({
    endsAt: event.ends_at,
    homeDepartsAt: null,
    now,
    startsAt: event.starts_at,
  });
  if (phase === "hidden") {
    return { eventName, status: "over", travel };
  }
  const { rows: people } = userId
    ? await db.listRows<BigEventParticipantRow>(DB, T.participants, [
        Query.equal("big_event_id", event.$id),
        Query.equal("user_id", userId),
        Query.limit(1),
      ])
    : { rows: [] };
  const participant = people[0];
  if (!participant) {
    return { eventName, status: "not_participant", travel };
  }
  return {
    status: "ok",
    view: await loadParticipantView({ db, event, locale, now, participant }),
  };
}

/** The phase with my home bus, when the buses show (C4). */
async function myPhase(
  db: TablesDB,
  event: BigEventRow,
  person: PlaceRow,
  now: Date
): Promise<PhaseInfo> {
  const base = { endsAt: event.ends_at, now, startsAt: event.starts_at };
  const plain = eventPhase({ ...base, homeDepartsAt: null });
  if (plain.phase === "hidden" || !busesShown(event)) {
    return plain;
  }
  const { seats } = await loadPlaces(db, event, person);
  return eventPhase({
    ...base,
    homeDepartsAt: seats.home?.home_departs_at ?? null,
  });
}

/**
 * My published big events that are not over yet, soonest first, for the
 * app's Home card (C8). Finds me by account across big events (ruling R5).
 */
export async function listMyBigEvents(input: {
  db: TablesDB;
  locale: Locale;
  now: Date;
  userId: string;
}): Promise<MyBigEvent[]> {
  const { db, locale, now, userId } = input;
  if (!userId) {
    return [];
  }
  const mine = await listAll<PlaceRow>(db, T.participants, [
    Query.equal("user_id", userId),
    Query.select(["$id", "big_event_id", "campus_id"]),
  ]);
  const byEvent = new Map<string, PlaceRow>();
  for (const row of mine) {
    if (!byEvent.has(row.big_event_id)) {
      byEvent.set(row.big_event_id, row);
    }
  }
  const events = await rowsWhereIn<BigEventRow>(
    db,
    T.events,
    "$id",
    [...byEvent.keys()],
    [Query.equal("status", ["published"])]
  );
  const listed = await Promise.all(
    events.flatMap((event) => {
      const person = byEvent.get(event.$id);
      return person
        ? [
            myPhase(db, event, person, now).then((info) => ({
              daysToGo: info.daysToGo,
              endsAt: event.ends_at,
              name: pickText(event.name_no, event.name_en, locale),
              phase: info.phase,
              slug: event.slug,
              startsAt: event.starts_at,
            })),
          ]
        : [];
    })
  );
  return listed
    .filter((item) => item.phase !== "hidden")
    .sort(
      (a, b) =>
        Date.parse(a.startsAt) - Date.parse(b.startsAt) ||
        a.slug.localeCompare(b.slug)
    );
}
