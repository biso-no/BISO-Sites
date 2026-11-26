import "server-only";

import { createAdminClient } from "@repo/api/server";
import { loadMyView } from "@repo/shared/big-events/view/load";
import type { ParticipantView } from "@repo/shared/big-events/view/types";
import { cache } from "react";
import { getLocale } from "@/app/actions/locale";
import { getLoggedInUser } from "@/lib/actions/user";

/** The big event behind a state: `travel` picks "trip" or neutral words (R25). */
interface Named {
  eventName: string;
  travel: boolean;
}

/**
 * The signed-in trip page, `/big-events/<slug>` (Stage 4 C9, spec D12).
 * The big-event tables are service-only, so the view is read with the admin
 * client, for the signed-in account only (`loadMyView` finds the participant
 * by `user_id`).
 */
export type TripView =
  | { state: "not_found" }
  | ({ state: "signed_out" } & Named)
  | ({ state: "needs_bi" } & Named)
  | ({ state: "not_on_list" } & Named)
  | ({ state: "over" } & Named)
  | { state: "ok"; view: ParticipantView };

/** What the page shows instead of the screen (a 404 aside). */
export type TripStateView = Exclude<
  TripView,
  { state: "ok" } | { state: "not_found" }
>;

/** `slugifyBigEventName` output: lowercase ASCII and dashes, at most 120. */
const SLUG_PATTERN = /^[a-z0-9-]{1,120}$/;

/**
 * The order matters. Without an account the big event is still looked up
 * (no participant data: `loadMyView` with no user only reads the event), so
 * an unknown slug is a 404 and an over trip says so before any sign-in. A
 * signed-in account on the list sees its trip whatever it signed in with;
 * only one that isn't on the list is asked for its BI account, since
 * tickets are connected to BI accounts.
 */
export async function readTrip(slug: string, now?: Date): Promise<TripView> {
  if (!SLUG_PATTERN.test(slug)) {
    return { state: "not_found" };
  }
  const [session, locale] = await Promise.all([getLoggedInUser(), getLocale()]);
  const { db } = await createAdminClient();
  const result = await loadMyView({
    db,
    locale,
    now: now ?? new Date(),
    slug,
    userId: session?.user.$id ?? "",
  });

  switch (result.status) {
    case "ok":
      return { state: "ok", view: result.view };
    case "not_found":
      return { state: "not_found" };
    case "over":
      return {
        eventName: result.eventName,
        state: "over",
        travel: result.travel,
      };
    default:
      break;
  }
  const { eventName, travel } = result;
  if (!session) {
    return { eventName, state: "signed_out", travel };
  }
  if (!session.profile?.student_id?.trim()) {
    return { eventName, state: "needs_bi", travel };
  }
  return { eventName, state: "not_on_list", travel };
}

/** One read per request: the page and its metadata both ask. */
export const loadTrip = cache((slug: string) => readTrip(slug));

/** The event's name and whether it has travel, when the page knows them. */
function tripEvent(trip: TripView): { name: string; travel: boolean } | null {
  if (trip.state === "ok") {
    return { name: trip.view.event.name, travel: trip.view.event.travel };
  }
  return "eventName" in trip
    ? { name: trip.eventName, travel: trip.travel }
    : null;
}

/** The event's name for the page title, when the page knows it. */
export function tripEventName(trip: TripView): string | null {
  return tripEvent(trip)?.name ?? null;
}

/**
 * The page's heading: "Your trip" (`tripTitle`) for a big event with
 * travel, else the event's own name, so a buddy week isn't called a trip
 * (ruling R25).
 */
export function tripHeading(trip: TripView, tripTitle: string): string {
  const event = tripEvent(trip);
  return event && !event.travel ? event.name : tripTitle;
}
