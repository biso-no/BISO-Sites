import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TripStateView } from "@/lib/big-events/trip";

vi.mock("server-only", () => ({}));
vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => (key: string) =>
    `${namespace}.${key}`,
}));
// The BI sign-in keeps where to come back to in its click handler; show it.
vi.mock("@/app/(public)/membership/join/gate-states", async (original) => ({
  ...(await original<
    typeof import("@/app/(public)/membership/join/gate-states")
  >()),
  NeedsBiSignInState: (props: {
    body?: string;
    failedText?: string;
    returnTo?: string;
    title?: string;
  }) =>
    createElement(
      "div",
      {
        "data-failed": props.failedText,
        "data-return-to": props.returnTo,
        "data-sign-in": "bi",
      },
      createElement("h2", null, props.title ?? "default-title"),
      createElement("p", null, props.body)
    ),
}));

const { TripStates } = await import("./trip-states");

const SLUG = "winter-games-2027";

function render(trip: TripStateView): string {
  return renderToStaticMarkup(createElement(TripStates, { slug: SLUG, trip }));
}

describe("states: signed out, not on the list, over, not found", () => {
  it("signed out: BI sign-in that comes back to the trip page", () => {
    const html = render({
      eventName: "Winter Games 2027",
      state: "signed_out",
    });
    expect(html).toContain('data-sign-in="bi"');
    expect(html).toContain('data-return-to="/big-events/winter-games-2027"');
    expect(html).toContain("Winter Games 2027");
    expect(html).toContain("bigEvents.trip.signedOut.body");
    expect(html).toContain('data-failed="bigEvents.trip.signInFailed"');
  });

  it("signed in without BI: asked to sign in with BI", () => {
    const html = render({ eventName: "Winter Games 2027", state: "needs_bi" });
    expect(html).toContain('data-sign-in="bi"');
    expect(html).toContain('data-return-to="/big-events/winter-games-2027"');
    expect(html).toContain("bigEvents.trip.needsBi.body");
  });

  it("not on the list: says so, and links to connecting a ticket", () => {
    const html = render({
      eventName: "Winter Games 2027",
      state: "not_on_list",
    });
    expect(html).toContain("bigEvents.trip.notOnList.title");
    expect(html).toContain("bigEvents.trip.notOnList.body");
    expect(html).toContain('href="/connect/help"');
    expect(html).toContain("bigEvents.trip.notOnList.cta");
    expect(html).not.toContain("data-sign-in");
  });

  it("over: says the trip is over, and offers nothing else", () => {
    const html = render({ eventName: "Winter Games 2027", state: "over" });
    expect(html).toContain("bigEvents.trip.over.title");
    expect(html).not.toContain("/connect/help");
    expect(html).not.toContain("data-sign-in");
  });
});
