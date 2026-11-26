/**
 * Where a big event's trip lives on the web, and when to offer the app
 * (Stage 4 C10). Pure, so the page and the `/app/` redirect share it.
 */

/** Browsers on devices the BISO app runs on. */
const PHONE_USER_AGENT = /iPhone|iPad|Android/i;

export function isPhoneUserAgent(
  userAgent: string | null | undefined
): boolean {
  return Boolean(userAgent && PHONE_USER_AGENT.test(userAgent));
}

/** The signed-in trip page, `/big-events/<slug>`. */
export function tripPath(slug: string): string {
  return `/big-events/${encodeURIComponent(slug)}`;
}

/**
 * The app's deep link for the same trip (spec D11). App versions that know
 * the route open it; any browser that lands on it is sent back to the trip
 * page by `app/big-events/[slug]/route.ts`.
 */
export function appTripPath(slug: string): string {
  return `/app${tripPath(slug)}`;
}

/**
 * "Open in the app": only while `big_events_app_screen` is on (off until the
 * app's first release with the screen is in the stores) and only on a phone.
 */
export function openInAppLink(input: {
  enabled: boolean;
  slug: string;
  userAgent: string | null;
}): string | null {
  return input.enabled && isPhoneUserAgent(input.userAgent)
    ? appTripPath(input.slug)
    : null;
}
