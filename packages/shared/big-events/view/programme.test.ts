import { describe, expect, it } from "vitest";
import { type ProgrammeItemView, programmeMoment } from "./programme";

const item = (
  id: string,
  startsAt: string,
  endsAt: string | null = null
): ProgrammeItemView => ({
  id,
  startsAt,
  endsAt,
  title: id,
  place: null,
  note: null,
});

const items = [
  item("dinner", "2027-01-08T17:00:00Z", "2027-01-08T19:00:00Z"),
  item("welcome", "2027-01-08T10:00:00Z", "2027-01-08T11:00:00Z"),
  item("party", "2027-01-08T20:00:00Z"),
  item("brunch", "2027-01-09T09:00:00Z"),
];

describe("programmeMoment", () => {
  it("now and next follow the clock", () => {
    expect(
      programmeMoment(items, new Date("2027-01-08T09:00:00Z"))
    ).toMatchObject({ now: null, next: { id: "welcome" } });
    expect(
      programmeMoment(items, new Date("2027-01-08T10:30:00Z"))
    ).toMatchObject({ now: { id: "welcome" }, next: { id: "dinner" } });
    expect(
      programmeMoment(items, new Date("2027-01-08T12:00:00Z"))
    ).toMatchObject({ now: null, next: { id: "dinner" } });
    // party has no end: runs until end of its Oslo day
    expect(
      programmeMoment(items, new Date("2027-01-08T22:00:00Z"))
    ).toMatchObject({ now: { id: "party" }, next: { id: "brunch" } });
    // 23:30 UTC is next Oslo day: party over, brunch not started
    expect(
      programmeMoment(items, new Date("2027-01-08T23:30:00Z"))
    ).toMatchObject({ now: null, next: { id: "brunch" } });
  });

  it("an item without an end stops when the next one starts", () => {
    const list = [
      item("a", "2027-01-08T10:00:00Z"),
      item("b", "2027-01-08T12:00:00Z", "2027-01-08T13:00:00Z"),
    ];
    expect(
      programmeMoment(list, new Date("2027-01-08T11:00:00Z")).now?.id
    ).toBe("a");
    expect(
      programmeMoment(list, new Date("2027-01-08T12:30:00Z")).now?.id
    ).toBe("b");
  });

  it("today lists only today's items in order", () => {
    const m = programmeMoment(items, new Date("2027-01-08T12:00:00Z"));
    expect(m.today.map((i) => i.id)).toEqual(["welcome", "dinner", "party"]);
  });
});
