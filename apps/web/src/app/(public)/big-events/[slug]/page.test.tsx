import { loadMessages } from "@repo/i18n/messages";
import { createTranslator, type Messages } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TripView } from "@/lib/big-events/trip";
import { noTravel, tripView } from "@/test/big-event-view";

const NOT_FOUND = "NEXT_NOT_FOUND";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari/605.1.15";

const loadTrip = vi.hoisted(() => vi.fn());
const isFeatureEnabled = vi.hoisted(() => vi.fn());
const userAgent = vi.hoisted(() => ({ value: "" }));

vi.mock("server-only", () => ({}));
// The app's own message type (no AppConfig), as `getTranslations` sees it.
vi.mock("next-intl/server", async () => {
  const messages: Messages = await loadMessages("en");
  return {
    getTranslations: async (namespace: string) =>
      createTranslator({ locale: "en", messages, namespace }),
  };
});
vi.mock("next-intl", async (original) => {
  const actual = await original<typeof import("next-intl")>();
  const messages: Messages = await loadMessages("en");
  return {
    ...actual,
    useTranslations: (namespace: string) =>
      actual.createTranslator({ locale: "en", messages, namespace }),
  };
});
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error(NOT_FOUND);
  },
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "user-agent": userAgent.value })),
}));
vi.mock("@repo/shared/utils/feature-flags-server", () => ({
  isFeatureEnabled,
}));
vi.mock("@/app/actions/locale", () => ({ getLocale: vi.fn(async () => "en") }));
vi.mock("@repo/api/server", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/actions/user", () => ({ getLoggedInUser: vi.fn() }));
vi.mock("@/lib/big-events/trip", async (original) => ({
  ...(await original<typeof import("@/lib/big-events/trip")>()),
  loadTrip,
}));

const { default: TripPage, generateMetadata } = await import("./page");

const params = Promise.resolve({ slug: "winter-games-2027" });

async function renderPage(trip: TripView): Promise<string> {
  loadTrip.mockResolvedValue(trip);
  return renderToStaticMarkup((await TripPage({ params })) as ReactElement);
}

beforeEach(() => {
  loadTrip.mockReset();
  isFeatureEnabled.mockReset();
  isFeatureEnabled.mockResolvedValue(false);
  userAgent.value = IPHONE;
});

describe("the trip page", () => {
  it("is a 404 for a big event students can't see", async () => {
    loadTrip.mockResolvedValue({ state: "not_found" });
    await expect(TripPage({ params })).rejects.toThrow(NOT_FOUND);
  });

  it("shows my trip", async () => {
    const html = await renderPage({ state: "ok", view: tripView("before") });
    expect(html).toContain("<h1");
    expect(html).toContain("Your trip");
    expect(html).toContain("Your bus out");
    expect(html).toContain("10 days to go");
  });

  it("shows a state when it can't show the trip", async () => {
    const html = await renderPage({
      eventName: "Winter Games 2027",
      state: "not_on_list",
      travel: true,
    });
    // Ruling R22: most people here have a ticket they haven't connected.
    expect(html).toContain("No ticket is connected to this account");
    expect(html).toContain("use its link to connect your ticket");
    expect(html).not.toContain("not on the list");
    expect(html).toContain('href="/connect/help"');
    expect(html).not.toContain("Your bus out");
  });

  it("is kept out of search engines, titled by the event when known", async () => {
    loadTrip.mockResolvedValue({
      eventName: "Winter Games 2027",
      state: "signed_out",
      travel: true,
    });
    const named = await generateMetadata({ params });
    expect(named.robots).toEqual({ follow: false, index: false });
    expect(named.title).toBe("Winter Games 2027 | BISO");

    loadTrip.mockResolvedValue({ state: "not_found" });
    const unnamed = await generateMetadata({ params });
    expect(unnamed.robots).toEqual({ follow: false, index: false });
    expect(unnamed.title).toBe("Your trip | BISO");
  });
});

/** The page's one `<h1>`, from the page header. */
const H1 = /<h1[^>]*>(.*?)<\/h1>/s;

function heading(html: string): string {
  return html.match(H1)?.[1] ?? "";
}

describe("a big event without travel uses neutral words (R25)", () => {
  it("is titled by the event's name, not 'Your trip'", async () => {
    const html = await renderPage({
      state: "ok",
      view: noTravel(tripView("before")),
    });
    expect(heading(html)).toContain("Buddy Week 2027");
    expect(html).not.toContain("Your trip");

    const withTravel = await renderPage({
      state: "ok",
      view: tripView("before"),
    });
    expect(heading(withTravel)).toContain("Your trip");
  });

  it("says the event is over, not the trip", async () => {
    const html = await renderPage({
      eventName: "Buddy Week 2027",
      state: "over",
      travel: false,
    });
    expect(heading(html)).toContain("Buddy Week 2027");
    expect(html).toContain("This event is over");
    expect(html).not.toContain("This trip is over");
    expect(html).not.toContain("Your trip");

    const trip = await renderPage({
      eventName: "Winter Games 2027",
      state: "over",
      travel: true,
    });
    expect(trip).toContain("This trip is over");
  });
});

describe("open in the app only with the switch on a phone", () => {
  const ok: TripView = { state: "ok", view: tripView("during") };
  const APP_LINK = 'href="biso://big-event?slug=winter-games-2027"';
  const STORE_IOS = 'data-store-platform="ios"';
  const STORE_ANDROID = 'data-store-platform="android"';

  it("on a phone with the switch on", async () => {
    isFeatureEnabled.mockResolvedValue(true);
    const html = await renderPage(ok);
    expect(isFeatureEnabled).toHaveBeenCalledWith("big_events_app_screen");
    expect(html).toContain(APP_LINK);
    expect(html).toContain("Open in the app");
    // Ruling R26: a phone without the app gets the stores, not a dead link.
    expect(html).toContain("Get the BISO app");
    expect(html).toContain(STORE_IOS);
    expect(html).toContain(STORE_ANDROID);
    expect(html.indexOf(APP_LINK)).toBeLessThan(html.indexOf(STORE_IOS));
  });

  it("not with the switch off", async () => {
    isFeatureEnabled.mockResolvedValue(false);
    const html = await renderPage(ok);
    expect(html).not.toContain(APP_LINK);
    expect(html).not.toContain(STORE_IOS);
  });

  it("not on a computer", async () => {
    isFeatureEnabled.mockResolvedValue(true);
    userAgent.value = MAC;
    const html = await renderPage(ok);
    expect(html).not.toContain(APP_LINK);
    expect(html).not.toContain(STORE_IOS);
  });
});
