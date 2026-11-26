import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => (key: string) =>
    `${namespace}.${key}`,
}));
vi.mock("@/app/actions/big-event-connect", () => ({
  connectTicket: vi.fn(),
}));

const { ConnectStates } = await import("./connect-states");

function render(view: Parameters<typeof ConnectStates>[0]["view"]): string {
  return renderToStaticMarkup(
    createElement(ConnectStates, { token: "t".repeat(43), view })
  );
}

test("an ended big event's link says so, with no new link to ask for", () => {
  const html = render({ state: "ended" });
  expect(html).toContain("bigEvents.connect.ended.title");
  expect(html).not.toContain("bigEvents.connect.invalid");
  expect(html).not.toContain("/connect/help");
});

test("a link that doesn't work offers a new one", () => {
  const html = render({ state: "invalid" });
  expect(html).toContain("bigEvents.connect.invalid.title");
  expect(html).toContain('href="/connect/help"');
  expect(html).toContain("bigEvents.connect.invalid.cta");
});

test("a connected ticket links to the trip page, and not into the app yet", () => {
  const html = render({
    eventName: "Winter Games 2027",
    slug: "winter-games-2027",
    state: "connected",
    travel: true,
  });
  expect(html).toContain("bigEvents.connect.connected.title");
  expect(html).toContain("bigEvents.connect.connected.body");
  expect(html).toContain('href="/big-events/winter-games-2027"');
  expect(html).toContain("bigEvents.connect.connected.seeTrip");
  // Ruling R32 (Stage 1): no "Open in the app" on this page.
  expect(html).not.toContain("/app/big-events/");
  expect(html).not.toContain("biso://");
});

test("without travel, the connected ticket links to the event page (R25)", () => {
  const html = render({
    eventName: "Buddy Week 2027",
    slug: "buddy-week-2027",
    state: "connected",
    travel: false,
  });
  expect(html).toContain('href="/big-events/buddy-week-2027"');
  expect(html).toContain("bigEvents.connect.connected.seeEvent");
  expect(html).toContain("bigEvents.connect.connected.bodyEvent");
  expect(html).not.toContain("bigEvents.connect.connected.seeTrip");
  expect(html).not.toContain("bigEvents.connect.connected.body<");
});

test("the event-page words are plain, in both languages (R25)", async () => {
  const { loadMessages } = await import("@repo/i18n/messages");
  const connected = async (locale: "en" | "no") =>
    (
      (await loadMessages(locale)) as unknown as {
        bigEvents: {
          connect: { connected: { bodyEvent: string; seeEvent: string } };
        };
      }
    ).bigEvents.connect.connected;
  expect(await connected("en")).toMatchObject({
    bodyEvent:
      "Your programme and updates are on the event page, and in the BISO app.",
    seeEvent: "See the event page",
  });
  expect(await connected("no")).toMatchObject({
    bodyEvent:
      "Programmet og oppdateringene dine finner du på arrangementssiden, og i BISO-appen.",
    seeEvent: "Se arrangementssiden",
  });
});

test("the connected copy names the trip page and the app", async () => {
  // Ruling R16b: no longer "only in the app".
  const { loadMessages } = await import("@repo/i18n/messages");
  const body = async (locale: "en" | "no") =>
    (
      (await loadMessages(locale)) as unknown as {
        bigEvents: { connect: { connected: { body: string } } };
      }
    ).bigEvents.connect.connected.body;
  expect(await body("en")).toBe(
    "Your bus, room and updates are on your trip page, and in the BISO app."
  );
  expect(await body("no")).toBe(
    "Bussen, rommet og oppdateringene dine finner du på siden for turen din, og i BISO-appen."
  );
});
