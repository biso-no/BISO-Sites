import "server-only";

import { createHash } from "node:crypto";
import { Query } from "@repo/api";
import { BIG_EVENT_TABLES } from "@repo/shared/big-events/tables";
import type {
  BigEventGroupRow,
  BigEventParticipantRow,
  BigEventRow,
} from "@repo/shared/big-events/types";
import type { PreviewParticipant } from "@repo/shared/big-events/view/load";
import { z } from "zod";
import {
  canSeeGroup,
  canSeeParticipant,
  participantCampusFilter,
} from "@/lib/big-events/access";
import type { AdminDb, GrantedAccess } from "@/lib/big-events/action-helpers";
import { participantName } from "@/lib/big-events/participant-list";

/**
 * The Content tab's preview (spec D8, C12): who it can show, and the person
 * or bus asked for once the caller may see them. Plain module.
 */

const DATABASE_ID = "app";
const T = BIG_EVENT_TABLES;
/** "Preview as" lists at most this many people; the search covers them. */
const PREVIEW_PEOPLE_MAX = 200;
const BUSES_MAX = 100;
const NAMES = new Intl.Collator("nb", { numeric: true });

/** Only what "Preview as" shows: an id and a name. */
export interface PreviewChoice {
  id: string;
  name: string;
}

export interface PreviewChoices {
  /** With the campus, so buses of the same name can be told apart. */
  buses: (PreviewChoice & { campusId: string | null })[];
  /** More people than `PREVIEW_PEOPLE_MAX` could be seen. */
  capped: boolean;
  people: PreviewChoice[];
}

/** One participant, or "someone on" one bus. */
export type PreviewAs = { participantId: string } | { busId: string };

const rowId = z.string().min(1).max(36);

export const previewRequestSchema = z.object({
  as: z.union([
    z.object({ participantId: rowId }).strict(),
    z.object({ busId: rowId }).strict(),
  ]),
  at: z.iso.datetime({ offset: true }),
  locale: z.enum(["no", "en"]),
});

const byName = (a: PreviewChoice, b: PreviewChoice) =>
  NAMES.compare(a.name, b.name) || a.id.localeCompare(b.id);

/**
 * The people (the first 200 the caller may see) and, when the big event has
 * travel, the buses the caller may see, by name.
 */
export async function loadPreviewChoices(
  db: AdminDb,
  event: BigEventRow,
  access: GrantedAccess
): Promise<PreviewChoices> {
  const byEvent = Query.equal("big_event_id", [event.$id]);
  const [people, buses] = await Promise.all([
    db.listRows<BigEventParticipantRow>(DATABASE_ID, T.participants, [
      byEvent,
      ...participantCampusFilter(access),
      Query.select(["$id", "campus_id", "first_name", "last_name"]),
      Query.limit(PREVIEW_PEOPLE_MAX),
    ]),
    event.travel_enabled === true
      ? db.listRows<BigEventGroupRow>(DATABASE_ID, T.groups, [
          byEvent,
          Query.equal("kind", ["bus"]),
          Query.select(["$id", "campus_id", "name"]),
          Query.limit(BUSES_MAX),
        ])
      : { rows: [] },
  ]);
  return {
    buses: buses.rows
      .filter((bus) => canSeeGroup(access, bus))
      .map((bus) => ({ campusId: bus.campus_id, id: bus.$id, name: bus.name }))
      .sort(byName),
    capped: people.total > PREVIEW_PEOPLE_MAX,
    people: people.rows
      .filter((row) => canSeeParticipant(access, row))
      .map((row) => ({ id: row.$id, name: participantName(row) }))
      .sort(byName),
  };
}

async function rowOf<R extends BigEventGroupRow | BigEventParticipantRow>(
  db: AdminDb,
  table: string,
  event: BigEventRow,
  id: string
): Promise<R | null> {
  const { rows } = await db.listRows<R>(DATABASE_ID, table, [
    Query.equal("$id", [id]),
    Query.equal("big_event_id", [event.$id]),
    Query.limit(1),
  ]);
  return rows[0] ?? null;
}

/**
 * The participant row, or "someone on" the bus with the bus's campus, when
 * it is on this big event and the caller may see it (D2).
 */
export async function resolvePreviewAs(
  db: AdminDb,
  event: BigEventRow,
  access: GrantedAccess,
  as: PreviewAs
): Promise<
  | { ok: true; participant: BigEventParticipantRow | PreviewParticipant }
  | { error: "no_access" | "not_found"; ok: false }
> {
  if ("busId" in as) {
    const bus = await rowOf<BigEventGroupRow>(db, T.groups, event, as.busId);
    if (bus?.kind !== "bus") {
      return { error: "not_found", ok: false };
    }
    if (!canSeeGroup(access, bus)) {
      return { error: "no_access", ok: false };
    }
    return {
      ok: true,
      participant: { busId: bus.$id, campusId: bus.campus_id, kind: "bus" },
    };
  }
  const person = await rowOf<BigEventParticipantRow>(
    db,
    T.participants,
    event,
    as.participantId
  );
  if (!person) {
    return { error: "not_found", ok: false };
  }
  if (!canSeeParticipant(access, person)) {
    return { error: "no_access", ok: false };
  }
  return { ok: true, participant: person };
}

/**
 * A short fingerprint of what the Content tab shows. The tab refreshes
 * after every save, delete, move or switch; a new fingerprint tells the
 * preview to load again.
 */
export function contentVersion(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("base64url")
    .slice(0, 16);
}
