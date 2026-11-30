import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";
import { loadMessages } from "@repo/i18n/messages";
import { eventPhase } from "@repo/shared/big-events/view/phase";
import type {
  BusView,
  ParticipantView,
} from "@repo/shared/big-events/view/types";
import { act, createElement, useState } from "react";
import {
  findButton,
  findByAriaLabel,
  findElements,
  type TestElement,
} from "@/test/react-dom-harness";
import {
  click,
  contentActions,
  createMounter,
  installContentMocks,
  settle,
  type,
} from "../test-setup";

installContentMocks();

const trip = {
  endsAt: "2027-01-27T17:00:00.000+00:00",
  startsAt: "2027-01-24T07:00:00.000+00:00",
};
/** 14:00 in Oslo on the last day. */
const HOME_DEPARTS = "2027-01-27T13:00:00.000Z";
/** Past the 250 ms the preview waits for the slider to rest. */
const DEBOUNCE = 300;

function bus(departsAt: string): BusView {
  return {
    arrivalNote: null,
    contactName: null,
    contactPhone: null,
    departsAt,
    mapsUrl: null,
    meetingPoint: "BI Nydalen",
    name: "Bus 2",
  };
}

/** The screen at `at`, as `loadParticipantView` would give it. */
function viewAt(
  at: string,
  locale: "no" | "en",
  homeDepartsAt: string | null = HOME_DEPARTS
): ParticipantView {
  return {
    buses: {
      home: homeDepartsAt ? bus(homeDepartsAt) : null,
      out: bus("2027-01-24T05:00:00.000Z"),
      published: true,
    },
    checklist: [],
    contacts: [],
    event: {
      endsAt: trip.endsAt,
      heroImageUrl: null,
      name: locale === "no" ? "Vinterlekene" : "Winter Games",
      placeAddress: null,
      placeName: "Hafjell",
      slug: "winter-games-2027",
      startsAt: trip.startsAt,
      travel: true,
    },
    groups: [],
    info: [],
    links: [],
    me: { connected: false, firstName: "", membershipValid: null },
    moment: { next: null, now: null, today: [] },
    phase: eventPhase({ ...trip, homeDepartsAt, now: new Date(at) }),
    programme: [],
    room: null,
    updates: [],
  };
}

/** Answers like the action: the screen at the moment asked for. */
const answer = async (
  _id: string,
  _as: unknown,
  at: string,
  locale: "no" | "en"
) => ({ ok: true as const, view: viewAt(at, locale) });
const previewParticipantView = spyOn(
  contentActions,
  "previewParticipantView"
).mockImplementation(answer);
afterAll(() => previewParticipantView.mockRestore());

const { ContentPreview } = await import("./content-preview");

const [en, no] = await Promise.all([loadMessages("en"), loadMessages("no")]);
const props = {
  bigEventId: "b1",
  choices: {
    buses: [
      { campusId: "1", id: "bus-2", name: "Bus 2" },
      { campusId: "1", id: "bus-10", name: "Bus 10" },
    ],
    people: [
      { id: "p-kari", name: "Kari Berg" },
      { id: "p-ola", name: "Ola Nordmann" },
    ],
  },
  contentVersion: "v1",
  screenMessages: { en: en.bigEvents.screen, no: no.bigEvents.screen },
  travel: true,
  trip,
};

const mounter = createMounter();
afterEach(() => mounter.unmount());
afterAll(() => mounter.restore());
beforeEach(() => {
  previewParticipantView.mockClear();
  previewParticipantView.mockImplementation(answer);
});

function phaseShown(container: TestElement): string | null {
  const [screen] = findElements(container, (element) =>
    element.hasAttribute("data-phase")
  );
  return screen?.getAttribute("data-phase") ?? null;
}

/** The slider, named by its visible label "When" (no aria-label of its own). */
function sliderIn(container: TestElement): TestElement {
  const [slider] = findElements(
    container,
    (element) => element.tagName === "INPUT" && element.type === "range"
  );
  if (!(slider && !slider.hasAttribute("aria-label"))) {
    throw new Error("No slider named by its label");
  }
  const id = slider.getAttribute("id") ?? slider.id;
  const [label] = findElements(
    container,
    (element) =>
      element.tagName === "LABEL" && element.getAttribute("for") === id
  );
  expect(label?.textContent).toBe("When");
  return slider;
}

const lastCall = () => previewParticipantView.mock.calls.at(-1);

async function mounted(overrides: Partial<typeof props> = {}) {
  const container = await mounter.mount(ContentPreview, {
    ...props,
    ...overrides,
  });
  await settle(DEBOUNCE);
  return container;
}

describe("ContentPreview", () => {
  test("slider presets move the phase", async () => {
    const container = await mounted();
    // Someone on the first bus, three days before the start at 12:00.
    expect(lastCall()).toEqual([
      "b1",
      { busId: "bus-2" },
      "2027-01-21T11:00:00.000Z",
      "en",
    ]);
    expect(phaseShown(container)).toBe("before");
    expect(findButton(container, "Before").getAttribute("aria-pressed")).toBe(
      "true"
    );

    await click(findButton(container, "During"));
    await settle(DEBOUNCE);
    expect(lastCall()?.[2]).toBe("2027-01-25T11:00:00.000Z");
    expect(phaseShown(container)).toBe("during");

    await click(findButton(container, "Going home"));
    await settle(DEBOUNCE);
    expect(lastCall()?.[2]).toBe("2027-01-27T11:00:00.000Z");
    expect(phaseShown(container)).toBe("going_home");
    const pressed = (label: string) =>
      findButton(container, label).getAttribute("aria-pressed");
    expect([pressed("During"), pressed("Going home")]).toEqual([
      "false",
      "true",
    ]);

    await click(findButton(container, "After"));
    await settle(DEBOUNCE);
    expect(phaseShown(container)).toBe("after");

    // The slider moves in whole hours; dragging asks once it rests.
    const calls = previewParticipantView.mock.calls.length;
    const slider = sliderIn(container);
    for (const step of ["10", "11", "12"]) {
      await type(slider, step);
    }
    await settle(DEBOUNCE);
    expect(previewParticipantView.mock.calls.length).toBe(calls + 1);
    // 12 hours after 14 days before the start.
    expect(lastCall()?.[2]).toBe("2027-01-10T19:00:00.000Z");
    expect(phaseShown(container)).toBe("before");
    expect(container.textContent).toContain("Sun 10 Jan, 20:00");
  });

  test("preview as someone found by name", async () => {
    const container = await mounted();
    expect(container.textContent).toContain("Showing: Someone on Bus 2");

    await type(findByAriaLabel(container, "Find a participant"), "kar");
    expect(() => findButton(container, "Ola Nordmann")).toThrow();
    await click(findButton(container, "Kari Berg"));
    await settle(DEBOUNCE);
    expect(lastCall()?.[1]).toEqual({ participantId: "p-kari" });
    expect(container.textContent).toContain("Showing: Kari Berg");

    await click(findButton(container, "Someone on Bus 10"));
    await settle(DEBOUNCE);
    expect(lastCall()?.[1]).toEqual({ busId: "bus-10" });
  });

  test("buses of several campuses say which campus", async () => {
    const container = await mounted({
      choices: {
        ...props.choices,
        buses: [
          { campusId: "2", id: "bus-1-bergen", name: "Bus 1" },
          { campusId: "1", id: "bus-1-oslo", name: "Bus 1" },
        ],
      },
    });
    expect(container.textContent).toContain(
      "Showing: Someone on Bus 1 (Bergen)"
    );
    await click(findButton(container, "Someone on Bus 1 (Oslo)"));
    await settle(DEBOUNCE);
    expect(lastCall()?.[1]).toEqual({ busId: "bus-1-oslo" });
  });

  test("without buses the first participant is shown", async () => {
    await mounted({
      choices: { ...props.choices, buses: [] },
      travel: false,
    });
    expect(lastCall()?.[1]).toEqual({ participantId: "p-kari" });
  });

  test("Norsk shows the screen in Norwegian", async () => {
    const container = await mounted();
    expect(container.textContent).toContain("Winter Games");
    await click(findButton(container, "Norsk"));
    await settle(DEBOUNCE);
    expect(lastCall()?.[3]).toBe("no");
    expect(container.textContent).toContain("Vinterlekene");
    expect(container.textContent).toContain("Bussen din ut");
  });

  test("going home is off without a bus home", async () => {
    previewParticipantView.mockImplementation(async (_id, _as, at, locale) => ({
      ok: true,
      view: viewAt(at, locale, null),
    }));
    const container = await mounted();
    expect(
      findButton(container, "Going home").hasAttribute("disabled")
    ).toBeTrue();
    expect(container.textContent).toContain(
      "“Going home” needs published bus lists, Travel (buses) turned on and a bus home with a departure time."
    );
  });

  test("says why the bus is missing before the lists are published", async () => {
    previewParticipantView.mockImplementation(async (...args) => {
      const answered = await answer(...args);
      return {
        ...answered,
        view: {
          ...answered.view,
          buses: { home: null, out: null, published: false },
        },
      };
    });
    const container = await mounted();
    expect(container.textContent).toContain(
      "Students see their bus once the bus lists are published."
    );
  });

  test("a refusal is said in plain words", async () => {
    previewParticipantView.mockImplementationOnce(async () => ({
      error: "no_access",
      ok: false,
    }));
    const container = await mounted();
    expect(container.textContent).toContain(
      "You can't see this person's screen."
    );
    expect(phaseShown(container)).toBeNull();
  });

  test("loads again after a save", async () => {
    let bump: () => void = () => undefined;
    function AfterSave() {
      const [version, setVersion] = useState(1);
      bump = () => setVersion((value) => value + 1);
      return createElement(ContentPreview, {
        ...props,
        contentVersion: `v${version}`,
      });
    }
    await mounter.mount(AfterSave, {});
    await settle(DEBOUNCE);
    expect(previewParticipantView).toHaveBeenCalledTimes(1);

    // The tab refreshes after a save; new content means a new version.
    await act(async () => bump());
    await settle(DEBOUNCE);
    expect(previewParticipantView).toHaveBeenCalledTimes(2);
    expect(lastCall()?.[1]).toEqual({ busId: "bus-2" });
  });
});
