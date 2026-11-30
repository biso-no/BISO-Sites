import { bigEventDeepLink } from "@repo/shared/big-events/messages/deep-link";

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
 * "Open in the app": only while `big_events_app_screen` is on (off until the
 * app's first release with the screen is in the stores) and only on a phone.
 *
 * The app's own `biso://` scheme, the deep link big event pushes carry
 * (ruling R14), not `/app/big-events/<slug>`: iOS doesn't follow a Universal
 * Link from a page on the same domain, so that tap would stay in Safari.
 * The `/app/` path stays the Universal Link for links from elsewhere.
 */
export function openInAppLink(input: {
  enabled: boolean;
  slug: string;
  userAgent: string | null;
}): string | null {
  return input.enabled && isPhoneUserAgent(input.userAgent)
    ? bigEventDeepLink(input.slug)
    : null;
}
