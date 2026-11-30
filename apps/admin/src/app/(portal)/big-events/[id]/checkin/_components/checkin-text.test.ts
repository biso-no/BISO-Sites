import { describe, expect, test } from "bun:test";
import {
  defaultBoardLeg,
  endFieldsFrom,
  expiresAtFrom,
  grantBusesText,
  isEmail,
  osloWhen,
  refusalKey,
} from "./checkin-text";

const ENDS_AT = "2027-01-27T17:00:00.000Z";
// The default end: the big event's end + 1 day, 18:00 in Oslo.
const DEFAULT_END = "2027-01-28T17:00:00.000Z";

describe("defaultBoardLeg", () => {
  const homes = ["2027-01-27T10:00:00.000Z", null, "2027-01-27T12:00:00.000Z"];

  test("Out until the Oslo day of the first home departure", () => {
    expect(
      defaultBoardLeg(homes, ENDS_AT, new Date("2027-01-24T06:00:00.000Z"))
    ).toBe("out");
    // 23:30 UTC on the 26th is already the 27th in Oslo.
    expect(
      defaultBoardLeg(homes, ENDS_AT, new Date("2027-01-26T23:30:00.000Z"))
    ).toBe("home");
    expect(
      defaultBoardLeg(homes, ENDS_AT, new Date("2027-01-28T09:00:00.000Z"))
    ).toBe("home");
  });

  test("without home departures, the big event's last day counts", () => {
    expect(
      defaultBoardLeg([null], ENDS_AT, new Date("2027-01-26T12:00:00.000Z"))
    ).toBe("out");
    expect(
      defaultBoardLeg([], ENDS_AT, new Date("2027-01-27T08:00:00.000Z"))
    ).toBe("home");
  });
});

describe("the end date fields", () => {
  const now = new Date("2027-01-20T12:00:00.000Z");

  test("start on the default end, in Oslo time", () => {
    expect(endFieldsFrom(DEFAULT_END)).toEqual({
      date: "2027-01-28",
      time: "18:00",
    });
  });

  test("the untouched default sends no end, so the server's default applies", () => {
    expect(expiresAtFrom(endFieldsFrom(DEFAULT_END), DEFAULT_END, now)).toBe(
      null
    );
  });

  test("a chosen Oslo date and time becomes a UTC instant", () => {
    expect(
      expiresAtFrom({ date: "2027-01-25", time: "12:00" }, DEFAULT_END, now)
    ).toBe("2027-01-25T11:00:00.000Z");
  });

  test("an empty or past end can't be sent", () => {
    for (const fields of [
      { date: "", time: "12:00" },
      { date: "2027-01-25", time: "" },
      { date: "2027-01-19", time: "12:00" },
    ]) {
      expect(expiresAtFrom(fields, DEFAULT_END, now)).toBeUndefined();
    }
  });
});

test("osloWhen writes a day and time in Oslo", () => {
  expect(osloWhen(DEFAULT_END, "en")).toBe("28 Jan 18:00");
  expect(osloWhen(DEFAULT_END, "no")).toBe("28. jan. 18:00");
});

test("isEmail accepts what the server accepts", () => {
  expect(isEmail(" kari@biso.no ")).toBe(true);
  for (const value of ["", "kari", "kari@biso", "ka ri@biso.no"]) {
    expect(isEmail(value)).toBe(false);
  }
});

describe("refusalKey", () => {
  test("each action's refusals as a plain sentence's key", () => {
    expect(refusalKey("invite", "invalid")).toBe("invite.invalid");
    expect(refusalKey("invite", "no_access")).toBe("invite.no_access");
    expect(refusalKey("invite", "not_found")).toBe("invite.not_found");
    expect(refusalKey("resend", "invalid")).toBe("resend.invalid");
    expect(refusalKey("resend", "no_access")).toBe("grant.no_access");
    expect(refusalKey("revoke", "not_found")).toBe("grant.not_found");
    expect(refusalKey("revoke", "invalid")).toBe("failed");
    expect(refusalKey("tick", "not_on_bus")).toBe("tick.not_on_bus");
    expect(refusalKey("tick", "no_access")).toBe("tick.no_access");
    expect(refusalKey("invite", "ended")).toBe("ended");
    expect(refusalKey("resend", "ended")).toBe("ended");
  });

  test("anything else is the general sentence", () => {
    expect(refusalKey("tick", "boom")).toBe("failed");
    expect(refusalKey("invite", "not_on_bus")).toBe("failed");
  });
});

test("grantBusesText names the buses the caller sees", () => {
  const words = {
    allBuses: "All buses",
    otherCampus: (count: number) => `${count} on other campuses`,
  };
  expect(
    grantBusesText({ allBuses: true, buses: [], otherCampusBuses: 0 }, words)
  ).toBe("All buses");
  expect(
    grantBusesText(
      {
        allBuses: false,
        buses: [
          { id: "b2", name: "Bus 2" },
          { id: "b4", name: "Bus 4" },
        ],
        otherCampusBuses: 2,
      },
      words
    )
  ).toBe("Bus 2, Bus 4, 2 on other campuses");
});
