import { loadMessages } from "@repo/i18n/messages";
import type { ParticipantView } from "@repo/shared/big-events/view/types";
import { BigEventScreen } from "@repo/ui/components/big-event-screen/big-event-screen";
import { screenCopyFrom } from "@repo/ui/components/big-event-screen/copy";
import { createTranslator, type Messages } from "next-intl";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { noTravel, tripView } from "@/test/big-event-view";

type Locale = "no" | "en";

async function render(
  view: ParticipantView,
  {
    app = null,
    locale = "en",
  }: { app?: { link: string; stores: ReactNode } | null; locale?: Locale } = {}
): Promise<string> {
  // The app's own message type (no AppConfig), as `getTranslations` sees it.
  const messages: Messages = await loadMessages(locale);
  const t = createTranslator({
    locale,
    messages,
    namespace: "bigEvents.screen",
  });
  return renderToStaticMarkup(
    createElement(BigEventScreen, {
      app,
      copy: screenCopyFrom(t),
      locale,
      view,
    })
  );
}

/** One item of today's list, by its state and title. */
const PAST_BREAKFAST =
  /<li[^>]*data-state="past"[^>]*>(?:(?!<\/li>).)*Breakfast/;
const CURRENT_SLALOM =
  /<li[^>]*aria-current="time"[^>]*>(?:(?!<\/li>).)*Slalom competition/;

/** `first` appears, and appears before `second`. */
function inOrder(html: string, first: string, second: string): boolean {
  const a = html.indexOf(first);
  const b = html.indexOf(second);
  return a >= 0 && b >= 0 && a < b;
}

describe("renders my bus, room and programme for each phase", () => {
  it("before: countdown, my bus out, room, latest update, checklist", async () => {
    const html = await render(tripView("before"));

    expect(html).toContain('data-phase="before"');
    expect(html).toContain("10 days to go");
    expect(html).toContain("Winter Games 2027");
    expect(html).toContain("Storefjell");

    // The out bus, in Oslo time, with the bus contact to call.
    expect(html).toContain("Your bus out");
    expect(html).toContain("Bus 2");
    expect(html).toContain("14:00");
    expect(html).toContain("BI Nydalen, main entrance");
    expect(html).toContain('href="https://maps.example.com/nydalen"');
    expect(html).toContain("Kari Nordmann");
    expect(html).toContain('href="tel:+4790000000"');

    // The room before check-in: no number yet, roommates by name, and
    // never the room's own name (ruling R24).
    expect(html).not.toContain("4-person room");
    expect(html).toContain("Ingrid Berg, Ola Hansen and Sander Lie");
    expect(html).toContain("Room number at check-in");

    // Buddy-group members by name; a team by its name only.
    expect(html).toContain("Fox");
    expect(html).toContain("Red team");

    // The pinned Important update first, then the latest of the others.
    expect(html).toContain("Latest update");
    expect(inOrder(html, "Afterski moved indoors", "Your bus out")).toBe(true);
    expect(inOrder(html, "Latest update", "Ski rental")).toBe(true);

    // Read-only checklist, with the automatic items' state for screen readers.
    expect(html).toContain("Before you go");
    expect(html).toContain("Ticket connected to the app");
    expect(html).toContain("Pack ski clothes, ID, charger");
    expect(html).not.toContain('type="checkbox"');

    // The order the mockup gives this phase.
    expect(inOrder(html, "Your bus out", "Your room")).toBe(true);
    expect(inOrder(html, "Your room", "Latest update")).toBe(true);
    expect(inOrder(html, "Latest update", "Before you go")).toBe(true);
    expect(inOrder(html, "Before you go", "Programme")).toBe(true);

    // Sections: programme, info, contacts, links.
    expect(html).toContain("Slalom competition");
    expect(html).toContain("Packing list");
    expect(html).toContain("<strong>wool</strong>");
    expect(html).toContain("Ola Vakt");
    expect(html).toContain('href="tel:+4791111111"');
    expect(html).toContain('href="mailto:trip@biso.no"');
    expect(html).toContain('href="https://forms.example.com/wg"');

    expect(html).not.toContain("Day 2 of 4");
    expect(html).not.toContain("Now");
  });

  it("before: no bus card until the bus lists are published", async () => {
    const html = await render(
      tripView("before", {
        buses: { home: null, out: null, published: false },
      })
    );
    expect(html).not.toContain("Your bus out");
    expect(html).not.toContain("Your bus home");
    expect(html).toContain("Your room");
  });

  it("during: Important on top, then Now / Next, today and my room", async () => {
    const html = await render(tripView("during"));

    expect(html).toContain('data-phase="during"');
    expect(html).toContain("Day 2 of 4");
    expect(html).not.toContain("days to go");

    expect(html).toContain("Important");
    expect(inOrder(html, "Afterski moved indoors", "Now")).toBe(true);
    expect(inOrder(html, "Now", "Next")).toBe(true);
    expect(html).toContain("Slalom competition");
    expect(html).toContain("until 16:00");
    expect(html).toContain("Dinner");

    // Today: what's past, what's on now.
    expect(html).toContain("Today");
    expect(html).toMatch(PAST_BREAKFAST);
    expect(html).toMatch(CURRENT_SLALOM);

    // My room has its number now.
    expect(html).toContain("Room 214");
    expect(inOrder(html, "Today", "Your room")).toBe(true);
    expect(html).not.toContain("Your bus out");
    expect(html).not.toContain("Before you go");
  });

  it("going home: my bus home first, then today and updates", async () => {
    const html = await render(tripView("going_home"));

    expect(html).toContain('data-phase="going_home"');
    expect(html).toContain("Going home");
    expect(html).toContain("Your bus home");
    expect(html).toContain("12:00");
    expect(html).toContain("Arrives at BI Nydalen around 15:30");
    expect(inOrder(html, "Your bus home", "Today")).toBe(true);
    expect(inOrder(html, "Today", "Ski rental")).toBe(true);
    expect(html).toContain("Check out, keys to reception");
    expect(html).not.toContain("Your bus out");
    expect(html).not.toContain("Before you go");
  });

  it("after: thanks and the links", async () => {
    const html = await render(tripView("after"));

    expect(html).toContain('data-phase="after"');
    expect(html).toContain("Thanks for coming!");
    expect(html).toContain('href="https://forms.example.com/wg"');
    expect(html).not.toContain("Your bus");
    expect(html).not.toContain("Your room");
    expect(html).not.toContain("Before you go");
    expect(html).not.toContain("Afterski moved indoors");
  });

  it("speaks Norwegian", async () => {
    const before = await render(tripView("before"), { locale: "no" });
    expect(before).toContain("10 dager igjen");
    expect(before).toContain("Bussen din ut");
    expect(before).toContain("Ingrid Berg, Ola Hansen og Sander Lie");

    const during = await render(tripView("during"), { locale: "no" });
    expect(during).toContain("Dag 2 av 4");
  });

  it("says when it starts today, and counts one day", async () => {
    const today = await render(
      tripView("before", {
        phase: { day: null, days: 4, daysToGo: 0, phase: "before" },
      })
    );
    expect(today).toContain("Starts today");

    const tomorrow = await render(
      tripView("before", {
        phase: { day: null, days: 4, daysToGo: 1, phase: "before" },
      }),
      { locale: "no" }
    );
    expect(tomorrow).toContain("1 dag igjen");
  });

  it("keeps an update's line breaks and shows its text as text", async () => {
    const html = await render(tripView("before"));
    expect(html).toContain(
      "Ski rental orders close Friday at 23:59.\nOrder at &lt;the desk&gt;."
    );
    expect(html).not.toContain("<the desk>");
  });
});

describe("the room card (ruling R24)", () => {
  // Imported rooms are named after the person who bought them.
  const BUYER = "Per Kjøpersen";

  it("is headed 'Your room', with the number when set, never the room's name", async () => {
    const before = await render(
      tripView("before", {
        room: { name: BUYER, number: null, roommates: ["Ingrid Berg"] },
      })
    );
    expect(before).toContain("Your room");
    expect(before).toContain("Room number at check-in");
    expect(before).toContain("With Ingrid Berg");
    expect(before).not.toContain(BUYER);

    const during = await render(
      tripView("during", {
        room: { name: BUYER, number: "214", roommates: ["Ingrid Berg"] },
      })
    );
    expect(during).toContain("Your room");
    expect(during).toContain("Room 214");
    expect(during).not.toContain(BUYER);
  });

  it("in Norwegian too", async () => {
    const html = await render(
      tripView("during", {
        room: { name: BUYER, number: "214", roommates: [] },
      }),
      { locale: "no" }
    );
    expect(html).toContain("Rommet ditt");
    expect(html).toContain("Rom 214");
    expect(html).not.toContain(BUYER);
  });
});

describe("after the week that follows the end (the admin preview's slider)", () => {
  const hidden = {
    phase: { day: null, days: 4, daysToGo: null, phase: "hidden" as const },
  };

  it("says the trip is over, or the event without travel (R25)", async () => {
    expect(await render(tripView("after", hidden))).toContain(
      "This trip is over"
    );
    const event = await render(noTravel(tripView("after", hidden)));
    expect(event).toContain("This event is over");
    expect(event).not.toContain("This trip is over");
    const norsk = await render(noTravel(tripView("after", hidden)), {
      locale: "no",
    });
    expect(norsk).toContain("Arrangementet er over");
  });
});

describe("open in the app", () => {
  const LINK = "biso://big-event?slug=winter-games-2027";
  const stores = createElement("p", { "data-stores": "" }, "Store buttons");

  it("shows the link and, under it, the store buttons it is given (R26)", async () => {
    const html = await render(tripView("before"), {
      app: { link: LINK, stores },
    });
    expect(html).toContain(`href="${LINK}"`);
    expect(html).toContain("Open in the app");
    expect(html).toContain("data-stores");
    expect(inOrder(html, "Open in the app", "Store buttons")).toBe(true);
  });

  it("shows nothing without one", async () => {
    const html = await render(tripView("before"));
    expect(html).not.toContain("biso://");
    expect(html).not.toContain("Open in the app");
    expect(html).not.toContain("data-stores");
  });
});
