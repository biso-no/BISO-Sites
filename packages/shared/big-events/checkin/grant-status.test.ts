import { describe, expect, it } from "vitest";
import {
  checkinAccessEnd,
  checkinGrantStatus,
  grantEndsAt,
} from "./grant-status";

const event = { ends_at: "2027-01-27T17:00:00.000Z" };
const DAY_AFTER_END = "2027-01-28T17:00:00.000Z";
const grant = (fields: {
  expires_at?: string | null;
  revoked_at?: string | null;
}) => ({ expires_at: null, revoked_at: null, ...fields });

describe("checkinGrantStatus", () => {
  it("a grant is active until its own end or the big event's end + 1 day", () => {
    const now = new Date("2027-01-25T12:00:00.000Z");
    expect(checkinGrantStatus(grant({}), event, now)).toBe("active");
    expect(
      checkinGrantStatus(
        grant({ expires_at: "2027-01-25T12:00:00.000Z" }),
        event,
        now
      )
    ).toBe("expired");
    expect(checkinGrantStatus(grant({}), event, new Date(DAY_AFTER_END))).toBe(
      "active"
    );
    expect(
      checkinGrantStatus(
        grant({ expires_at: "2027-03-01T00:00:00.000Z" }),
        event,
        new Date("2027-01-28T17:00:00.001Z")
      )
    ).toBe("expired");
  });

  it("revoked wins over expired", () => {
    expect(
      checkinGrantStatus(
        grant({
          expires_at: "2027-01-01T00:00:00.000Z",
          revoked_at: "2026-12-01T00:00:00.000Z",
        }),
        event,
        new Date("2027-01-25T12:00:00.000Z")
      )
    ).toBe("revoked");
  });
});

describe("grantEndsAt", () => {
  it("is the grant's own end, at the latest the big event's end + 1 day", () => {
    expect(checkinAccessEnd(event)).toBe(Date.parse(DAY_AFTER_END));
    expect(grantEndsAt(grant({}), event)).toBe(Date.parse(DAY_AFTER_END));
    expect(
      grantEndsAt(grant({ expires_at: "2027-01-26T00:00:00.000Z" }), event)
    ).toBe(Date.parse("2027-01-26T00:00:00.000Z"));
    expect(
      grantEndsAt(grant({ expires_at: "2027-03-01T00:00:00.000Z" }), event)
    ).toBe(Date.parse(DAY_AFTER_END));
  });
});
