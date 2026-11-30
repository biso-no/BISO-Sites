import { describe, expect, test } from "bun:test";
import type { BigEventAccess } from "@/lib/big-events/access";
import {
  type CheckinBus,
  checkinGrantView,
  checkinInviteSchema,
  contactViews,
  defaultGrantExpiry,
  grantableBuses,
  planCheckinGrant,
  sortGrantViews,
} from "./grants";

const OSLO = "1";
const BERGEN = "2";
const NOW = new Date("2027-01-20T12:00:00.000Z");
const event = { ends_at: "2027-01-27T17:00:00.000Z" };
const DAY_AFTER_END = "2027-01-28T17:00:00.000Z";

const full: BigEventAccess = { level: "full" };
const bergenEditor: BigEventAccess = {
  campusIds: [BERGEN],
  canEditSettings: true,
  level: "campus",
};

function bus(id: string, fields: Partial<CheckinBus> = {}): CheckinBus {
  return {
    $id: id,
    campus_id: BERGEN,
    contact_name: null,
    contact_user_id: null,
    name: id,
    ...fields,
  };
}

const buses = new Map(
  [
    bus("Buss 10"),
    bus("Buss 2"),
    bus("Oslo 1", { campus_id: OSLO }),
    bus("Felles", { campus_id: null }),
  ].map((row) => [row.$id, row])
);

const invite = (fields: Record<string, unknown> = {}) =>
  checkinInviteSchema.parse({
    busIds: ["Buss 2"],
    email: " Helper@Mail.Example ",
    name: " Kari ",
    ...fields,
  });

const plan = (access: BigEventAccess, fields: Record<string, unknown> = {}) =>
  planCheckinGrant(invite(fields), { access, buses, now: NOW });

describe("planCheckinGrant", () => {
  test("cleans the email and name and keeps the buses", () => {
    expect(plan(bergenEditor)).toEqual({
      busIds: ["Buss 2"],
      email: "helper@mail.example",
      expiresAt: null,
      name: "Kari",
      ok: true,
    });
    expect(
      plan(bergenEditor, { busIds: ["Buss 2", "Buss 2", "Buss 10"] })
    ).toMatchObject({ busIds: ["Buss 2", "Buss 10"] });
    expect(plan(bergenEditor, { name: "  " })).toMatchObject({ name: null });
  });

  test("an end date must be a date in the future", () => {
    expect(
      plan(bergenEditor, { expiresAt: "2027-01-25T00:00:00.000Z" })
    ).toMatchObject({ expiresAt: "2027-01-25T00:00:00.000Z" });
    for (const expiresAt of ["2027-01-19T00:00:00.000Z", "soon"]) {
      expect(plan(bergenEditor, { expiresAt })).toEqual({
        error: "invalid",
        ok: false,
      });
    }
  });

  test("refuses a bad email or a name longer than a grant holds", () => {
    expect(plan(bergenEditor, { email: "not-an-email" })).toEqual({
      error: "invalid",
      ok: false,
    });
    expect(plan(bergenEditor, { name: "x".repeat(121) })).toEqual({
      error: "invalid",
      ok: false,
    });
  });

  test("every bus takes full access; named buses must be ones the caller manages", () => {
    expect(plan(full, { busIds: [] })).toMatchObject({ busIds: [], ok: true });
    expect(plan(bergenEditor, { busIds: [] })).toEqual({
      error: "no_access",
      ok: false,
    });
    expect(plan(bergenEditor, { busIds: ["Buss 2", "Oslo 1"] })).toEqual({
      error: "no_access",
      ok: false,
    });
    expect(plan(bergenEditor, { busIds: ["Felles"] })).toEqual({
      error: "no_access",
      ok: false,
    });
    expect(plan(full, { busIds: ["Oslo 1", "Felles"] })).toMatchObject({
      ok: true,
    });
  });

  test("a bus that isn't on the big event is not found", () => {
    expect(plan(full, { busIds: ["Buss 99"] })).toEqual({
      error: "not_found",
      ok: false,
    });
  });
});

test("the default end is the big event's end + 1 day", () => {
  expect(defaultGrantExpiry(event)).toBe(DAY_AFTER_END);
});

function grantRow(fields: Record<string, unknown> = {}) {
  return {
    $createdAt: "2027-01-10T10:00:00.000Z",
    $id: "g1",
    bus_ids: ["Buss 2", "Oslo 1", "Gone"],
    email: "helper@mail.example",
    expires_at: "2027-03-01T00:00:00.000Z",
    invited_at: "2027-01-10T10:00:01.000Z",
    name: "Kari",
    revoked_at: null,
    ...fields,
  };
}

describe("checkinGrantView", () => {
  test("names the buses the caller sees and counts other campuses' buses", () => {
    const view = checkinGrantView(grantRow(), {
      access: bergenEditor,
      buses,
      event,
      now: NOW,
    });
    expect(view).toEqual({
      allBuses: false,
      buses: [{ id: "Buss 2", name: "Buss 2" }],
      canManage: false,
      createdAt: "2027-01-10T10:00:00.000Z",
      email: "helper@mail.example",
      expiresAt: DAY_AFTER_END,
      id: "g1",
      invitedAt: "2027-01-10T10:00:01.000Z",
      name: "Kari",
      otherCampusBuses: 1,
      revokedAt: null,
      status: "active",
    });
  });

  test("a grant for every bus, and the status labels", () => {
    const every = checkinGrantView(grantRow({ bus_ids: [] }), {
      access: full,
      buses,
      event,
      now: NOW,
    });
    expect(every).toMatchObject({
      allBuses: true,
      buses: [],
      canManage: true,
      otherCampusBuses: 0,
    });
    const revoked = grantRow({ revoked_at: "2027-01-15T00:00:00.000Z" });
    const expired = grantRow({ expires_at: "2027-01-19T00:00:00.000Z" });
    const ctx = { access: full, buses, event, now: NOW };
    expect(checkinGrantView(revoked, ctx).status).toBe("revoked");
    expect(checkinGrantView(expired, ctx).status).toBe("expired");
  });

  test("active grants come first, then by name", () => {
    const ctx = { access: full, buses, event, now: NOW };
    const views = sortGrantViews(
      [
        grantRow({ $id: "a", name: "Ola", revoked_at: NOW.toISOString() }),
        grantRow({ $id: "b", name: "Per" }),
        grantRow({ $id: "c", email: "anne@mail.example", name: null }),
      ].map((row) => checkinGrantView(row, ctx))
    );
    expect(views.map((view) => view.id)).toEqual(["c", "b", "a"]);
  });
});

test("grantable buses: the ones the caller manages, by name", () => {
  expect(grantableBuses(bergenEditor, [...buses.values()])).toEqual([
    { contactName: null, id: "Buss 2", name: "Buss 2" },
    { contactName: null, id: "Buss 10", name: "Buss 10" },
  ]);
  // Campus admins on National big events too (ruling R10).
  expect(
    grantableBuses({ ...bergenEditor, canEditSettings: false }, [
      ...buses.values(),
    ])
  ).toEqual([
    { contactName: null, id: "Buss 2", name: "Buss 2" },
    { contactName: null, id: "Buss 10", name: "Buss 10" },
  ]);
  expect(grantableBuses(null, [...buses.values()])).toEqual([]);
});

test("grantable buses name a bus contact who has no access yet (ruling R9)", () => {
  expect(
    grantableBuses(bergenEditor, [
      bus("Buss 2", { contact_name: " Kari " }),
      bus("Buss 3", { contact_name: "Nils", contact_user_id: "u-nils" }),
      bus("Buss 4", { contact_name: "  " }),
    ])
  ).toEqual([
    { contactName: "Kari", id: "Buss 2", name: "Buss 2" },
    // Nils already has access through his account.
    { contactName: null, id: "Buss 3", name: "Buss 3" },
    { contactName: null, id: "Buss 4", name: "Buss 4" },
  ]);
});

test("bus contacts: buses the caller sees with a linked account", () => {
  const withContacts = [
    bus("Buss 2", { contact_name: "Kari", contact_user_id: "u-kari" }),
    bus("Buss 10", { contact_user_id: "u-ola" }),
    bus("Oslo 1", {
      campus_id: OSLO,
      contact_name: "Per",
      contact_user_id: "u-per",
    }),
    bus("Buss 3", { contact_name: "Nils" }),
  ];
  expect(contactViews(bergenEditor, withContacts)).toEqual([
    { busId: "Buss 2", busName: "Buss 2", name: "Kari", userId: "u-kari" },
    { busId: "Buss 10", busName: "Buss 10", name: null, userId: "u-ola" },
  ]);
});
