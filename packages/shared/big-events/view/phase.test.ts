import { describe, expect, it } from "vitest";
import { eventPhase } from "./phase";

// Fri 8 Jan 2027 10:00 Oslo -> Mon 11 Jan 2027 14:00 Oslo (winter, UTC+1)
const base = {
  startsAt: "2027-01-08T09:00:00.000Z",
  endsAt: "2027-01-11T13:00:00.000Z",
  homeDepartsAt: "2027-01-11T08:00:00.000Z",
};

describe("eventPhase", () => {
  it("phases follow Oslo calendar days", () => {
    // 23:30 UTC on the 7th is already the 8th in Oslo: starts later today.
    const eve = eventPhase({ ...base, now: new Date("2027-01-07T23:30:00Z") });
    expect(eve).toMatchObject({
      phase: "before",
      daysToGo: 0,
      day: null,
      days: 4,
    });

    const twoDaysOut = eventPhase({
      ...base,
      now: new Date("2027-01-06T12:00:00Z"),
    });
    expect(twoDaysOut.daysToGo).toBe(2);

    const dayOne = eventPhase({
      ...base,
      now: new Date("2027-01-08T09:00:00Z"),
    });
    expect(dayOne).toMatchObject({ phase: "during", day: 1, days: 4 });

    // 23:30 UTC on the 9th is already Oslo day 3 (the 10th).
    const lateUtc = eventPhase({
      ...base,
      now: new Date("2027-01-09T23:30:00Z"),
    });
    expect(lateUtc).toMatchObject({ phase: "during", day: 3 });

    const day2 = eventPhase({ ...base, now: new Date("2027-01-09T12:00:00Z") });
    expect(day2).toMatchObject({ phase: "during", day: 2, days: 4 });

    const home = eventPhase({ ...base, now: new Date("2027-01-10T23:00:00Z") });
    expect(home).toMatchObject({ phase: "going_home", day: 4, days: 4 });

    const homeNoBus = eventPhase({
      ...base,
      homeDepartsAt: null,
      now: new Date("2027-01-11T10:00:00Z"),
    });
    expect(homeNoBus.phase).toBe("during");

    const after = eventPhase({
      ...base,
      homeDepartsAt: null,
      now: new Date("2027-01-11T13:00:01Z"),
    });
    expect(after).toMatchObject({ phase: "after", day: null, daysToGo: null });

    const lastAfter = eventPhase({
      ...base,
      now: new Date("2027-01-18T13:00:00Z"),
    });
    expect(lastAfter.phase).toBe("after");
    const hidden = eventPhase({
      ...base,
      now: new Date("2027-01-18T13:01:00Z"),
    });
    expect(hidden.phase).toBe("hidden");
  });

  it("going home wins over before and after", () => {
    const before = eventPhase({
      ...base,
      homeDepartsAt: "2027-01-07T20:00:00Z",
      now: new Date("2027-01-07T12:00:00Z"),
    });
    expect(before).toMatchObject({
      phase: "going_home",
      day: null,
      daysToGo: null,
    });
  });
});
