// Server-only through `sanitizeInfoHtml` (sanitize-html).
import "server-only";

/**
 * Big-event rows mapped to the parts of a `ParticipantView`, in one
 * language (`pickText`). Pure: `load.ts` reads the rows. Names, phones,
 * emails and URLs are not per language.
 */

import type { LocalizedVars } from "../messages/plan";
import { renderText } from "../messages/text";
import type { GroupLeg } from "../tables";
import type {
  BigEventContentRow,
  BigEventGroupRow,
  BigEventMessageRow,
  BigEventParticipantRow,
  BigEventRow,
} from "../types";
import { safeLinkUrl, safeWebUrl, sanitizeInfoHtml } from "./info-html";
import type { ProgrammeItemView } from "./programme";
import { type BusView, type ParticipantView, pickText } from "./types";

type Locale = "no" | "en";

/**
 * The automatic checklist items as students read them (C7). The admin's
 * switches use the same words (an admin test checks).
 */
export const AUTO_CHECKLIST = {
  membership: { en: "Membership valid", no: "Gyldig medlemskap" },
  ticket: { en: "Ticket connected to the app", no: "Billett koblet til appen" },
} as const;

/** The trimmed text, or null when there is none. */
export function present(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Travel is on only when switched on; not set means off. */
export const hasTravel = (event: BigEventRow): boolean =>
  event.travel_enabled === true;

export function eventView(
  event: BigEventRow,
  locale: Locale
): ParticipantView["event"] {
  return {
    endsAt: event.ends_at,
    heroImageUrl: present(event.hero_image_url),
    name: pickText(event.name_no, event.name_en, locale),
    placeAddress: present(event.place_address),
    placeName: present(event.place_name),
    slug: event.slug,
    startsAt: event.starts_at,
    travel: hasTravel(event),
  };
}

/** A bus on one leg, with the bus contact (C5 allows their name and phone). */
export function busView(bus: BigEventGroupRow, leg: GroupLeg): BusView {
  const home = leg === "home";
  return {
    arrivalNote: home ? present(bus.home_arrival_note) : null,
    contactName: present(bus.contact_name),
    contactPhone: present(bus.contact_phone),
    departsAt: (home ? bus.home_departs_at : bus.out_departs_at) ?? null,
    mapsUrl: safeWebUrl(home ? bus.home_maps_url : bus.out_maps_url),
    meetingPoint: present(
      home ? bus.home_meeting_point : bus.out_meeting_point
    ),
    name: bus.name,
  };
}

/** Text in my language, filled with my details in the language it is in. */
function rendered(
  no: string | null,
  en: string | null,
  locale: Locale,
  vars: LocalizedVars | null
): string {
  const text = pickText(no, en, locale);
  const own = locale === "no" ? no : en;
  const other: Locale = locale === "no" ? "en" : "no";
  // Not `forPush`: the first name stays (spec D6).
  return renderText(text, vars?.[text === own ? locale : other] ?? {});
}

/** One message sent to me, with my stored details (C6). */
export function updateView(
  message: BigEventMessageRow,
  vars: LocalizedVars | null,
  locale: Locale
): ParticipantView["updates"][number] {
  return {
    automatic: message.kind !== "manual",
    body: rendered(message.body_no, message.body_en, locale, vars),
    id: message.$id,
    important: message.important === true,
    pinned: message.pinned === true,
    sentAt: message.sent_at ?? message.$updatedAt,
    title: rendered(message.title_no, message.title_en, locale, vars),
  };
}

const bySort = (a: BigEventContentRow, b: BigEventContentRow) =>
  (a.sort ?? 0) - (b.sort ?? 0) || a.$id.localeCompare(b.$id);

/**
 * The checklist (C7): the automatic items unless switched off, ticked from
 * my data (unknown for a preview), then the organizers' items.
 */
function checklistView(
  items: BigEventContentRow[],
  event: BigEventRow,
  person: BigEventParticipantRow | null,
  locale: Locale
): ParticipantView["checklist"] {
  const checklist: ParticipantView["checklist"] = [];
  if (event.checklist_ticket !== false) {
    checklist.push({
      auto: "ticket",
      done: person ? Boolean(person.user_id) : null,
      id: "auto-ticket",
      text: AUTO_CHECKLIST.ticket[locale],
    });
  }
  if (event.checklist_membership !== false) {
    checklist.push({
      auto: "membership",
      done: person ? person.membership_valid === true : null,
      id: "auto-membership",
      text: AUTO_CHECKLIST.membership[locale],
    });
  }
  for (const row of items) {
    const text = pickText(row.title_no, row.title_en, locale);
    checklist.push({ auto: null, done: null, id: row.$id, text });
  }
  return checklist;
}

/**
 * The organizers' content (C1): programme by start, the rest by `sort`.
 * Info pages are sanitized on read (C3); links the page can't safely follow
 * are left out.
 */
export function contentViews(
  rows: BigEventContentRow[],
  event: BigEventRow,
  person: BigEventParticipantRow | null,
  locale: Locale
): Pick<
  ParticipantView,
  "checklist" | "contacts" | "info" | "links" | "programme"
> {
  const of = (kind: BigEventContentRow["kind"]) =>
    rows.filter((row) => row.kind === kind).sort(bySort);
  const pick = (no: string | null, en: string | null) =>
    pickText(no, en, locale);

  const programme: ProgrammeItemView[] = rows
    .flatMap((row) =>
      row.kind === "programme" && row.starts_at
        ? [
            {
              endsAt: row.ends_at ?? null,
              id: row.$id,
              note: present(pick(row.note_no, row.note_en)),
              place: present(pick(row.place_no, row.place_en)),
              startsAt: row.starts_at,
              title: pick(row.title_no, row.title_en),
            },
          ]
        : []
    )
    .sort(
      (a, b) =>
        Date.parse(a.startsAt) - Date.parse(b.startsAt) ||
        a.id.localeCompare(b.id)
    );

  return {
    checklist: checklistView(of("checklist"), event, person, locale),
    contacts: of("contact").map((row) => ({
      email: present(row.email),
      emergency: row.emergency === true,
      id: row.$id,
      name: present(row.name) ?? "",
      phone: present(row.phone),
      role: present(pick(row.title_no, row.title_en)),
    })),
    info: of("info").map((row) => ({
      html: sanitizeInfoHtml(pick(row.body_no, row.body_en)),
      id: row.$id,
      title: pick(row.title_no, row.title_en),
    })),
    links: of("link").flatMap((row) => {
      const url = safeLinkUrl(row.url);
      return url
        ? [{ id: row.$id, label: pick(row.title_no, row.title_en) || url, url }]
        : [];
    }),
    programme,
  };
}
