import { describe, expect, test } from "bun:test";
import { eventPhase } from "@repo/shared/big-events/view/phase";
import { atStep, presetMoments, previewRange, stepAt } from "./moments";

// 08:00 on Sunday 24 January to 18:00 on Wednesday 27 January, Oslo time.
const trip = {
  endsAt: "2027-01-27T17:00:00.000+00:00",
  startsAt: "2027-01-24T07:00:00.000+00:00",
};
/** 14:00 in Oslo on the last day. */
const homeDepartsAt = "2027-01-27T13:00:00.000+00:00";

const iso = (at: number | null) =>
  at === null ? null : new Date(at).toISOString();
const phaseAt = (at: number | null, home: string | null = homeDepartsAt) =>
  eventPhase({ ...trip, homeDepartsAt: home, now: new Date(at ?? 0) }).phase;

describe("presetMoments", () => {
  test("before, during, going home and after land in their phase", () => {
    const moments = presetMoments(trip, homeDepartsAt);
    // 3 days before the start at 12:00, the second day at 12:00, two hours
    // before the bus home leaves, and the day after the end.
    expect(iso(moments.before)).toBe("2027-01-21T11:00:00.000Z");
    expect(iso(moments.during)).toBe("2027-01-25T11:00:00.000Z");
    expect(iso(moments.going_home)).toBe("2027-01-27T11:00:00.000Z");
    expect(iso(moments.after)).toBe("2027-01-28T17:00:00.000Z");
    expect(phaseAt(moments.before)).toBe("before");
    expect(phaseAt(moments.during)).toBe("during");
    expect(phaseAt(moments.going_home)).toBe("going_home");
    expect(phaseAt(moments.after)).toBe("after");
  });

  test("going home needs a bus home", () => {
    expect(presetMoments(trip, null).going_home).toBeNull();
  });

  test("a one-day event is shown two hours in", () => {
    const day = {
      endsAt: "2027-03-01T20:00:00.000Z",
      startsAt: "2027-03-01T08:00:00.000Z",
    };
    expect(iso(presetMoments(day, null).during)).toBe(
      "2027-03-01T10:00:00.000Z"
    );
  });

  test("during stays inside a trip that ends before noon on day two", () => {
    const short = {
      endsAt: "2027-03-02T08:00:00.000Z",
      startsAt: "2027-03-01T08:00:00.000Z",
    };
    const { during } = presetMoments(short, null);
    expect(iso(during)).toBe("2027-03-01T20:00:00.000Z");
    expect(
      eventPhase({ ...short, homeDepartsAt: null, now: new Date(during ?? 0) })
        .phase
    ).toBe("during");
  });

  test("during never lands on the day the bus goes home", () => {
    // Saturday 6 March 08:00 to Sunday 7 March 18:00 in Oslo; the bus home
    // leaves at 14:00 on Sunday, so all of Sunday is going home.
    const weekend = {
      endsAt: "2027-03-07T17:00:00.000Z",
      startsAt: "2027-03-06T07:00:00.000Z",
    };
    const home = "2027-03-07T13:00:00.000Z";
    const moments = presetMoments(weekend, home);
    const phase = (at: number | null) =>
      eventPhase({ ...weekend, homeDepartsAt: home, now: new Date(at ?? 0) })
        .phase;
    expect(iso(moments.during)).toBe("2027-03-06T09:00:00.000Z");
    expect(phase(moments.during)).toBe("during");
    expect(phase(moments.going_home)).toBe("going_home");
    // Never both pressed at once.
    expect(moments.during).not.toBe(moments.going_home);
  });

  test("a one-day trip with the bus home that day has no during", () => {
    const day = {
      endsAt: "2027-03-01T20:00:00.000Z",
      startsAt: "2027-03-01T08:00:00.000Z",
    };
    const moments = presetMoments(day, "2027-03-01T17:00:00.000Z");
    expect(moments.during).toBeNull();
    expect(moments.going_home).not.toBeNull();
  });

  test("a bus leaving just after midnight stays on its own day", () => {
    // 01:00 in Oslo: two hours earlier is the day before.
    const early = "2027-01-27T00:00:00.000Z";
    const { going_home } = presetMoments(trip, early);
    expect(iso(going_home)).toBe("2027-01-26T23:00:00.000Z");
    expect(phaseAt(going_home, early)).toBe("going_home");
  });
});

describe("previewRange", () => {
  test("runs from 14 days before the start to 7 days after the end", () => {
    const range = previewRange(trip);
    expect(iso(range.min)).toBe("2027-01-10T07:00:00.000Z");
    expect(iso(range.max)).toBe("2027-02-03T17:00:00.000Z");
    expect(range.steps).toBe(24 * 24 + 10);
  });

  test("the last step is the last day shown, never past it", () => {
    // An end on the half hour leaves a part hour at the far end.
    const halfPast = { ...trip, endsAt: "2027-01-27T17:30:00.000Z" };
    const range = previewRange(halfPast);
    const last = atStep(range, range.steps);
    expect(last).toBe(range.max);
    expect(iso(last)).toBe("2027-02-03T17:30:00.000Z");
    expect(
      eventPhase({ ...halfPast, homeDepartsAt: null, now: new Date(last) })
        .phase
    ).toBe("after");
  });

  test("steps are whole hours and stay inside the range", () => {
    const range = previewRange(trip);
    const during = Date.parse("2027-01-25T11:00:00.000Z");
    expect(atStep(range, stepAt(range, during))).toBe(during);
    expect(stepAt(range, range.min - 1_000_000_000)).toBe(0);
    expect(stepAt(range, range.max + 1_000_000_000)).toBe(range.steps);
  });
});
