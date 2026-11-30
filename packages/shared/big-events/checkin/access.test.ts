import { beforeEach, describe, expect, it, vi } from "vitest";
import { BIG_EVENT_TABLES } from "../tables";
import {
  asDb,
  END,
  FakeDb,
  OUT_DAY,
  type Row,
  seedBus,
  seedEvent,
} from "./test-db";

vi.mock("server-only", () => ({}));
const { checkinAccessFor, maySeeBus } = await import("./access");

const DAY_AFTER_END = "2027-01-28T15:00:00.000Z";
let db: FakeDb;

function grant(id: string, bigEventId: string, extra: Partial<Row> = {}) {
  db.seed(BIG_EVENT_TABLES.checkinGrants, {
    $id: id,
    big_event_id: bigEventId,
    bus_ids: [],
    email: "helper@mail.example",
    expires_at: DAY_AFTER_END,
    granted_by: "u-admin",
    invited_at: null,
    name: null,
    revoked_at: null,
    user_id: "u-helper",
    ...extra,
  });
}

beforeEach(() => {
  db = new FakeDb();
});

describe("checkinAccessFor", () => {
  it("access follows grants, bus limits, expiry and bus contacts", async () => {
    // be1: a grant for Bus 2 only, and I'm the contact on Bus 4.
    seedEvent(db, "be1");
    seedBus(db, "b2", "Bus 2");
    seedBus(db, "b3", "Bus 3");
    seedBus(db, "b4", "Bus 4", { contact_user_id: "u-helper" });
    grant("g1", "be1", { bus_ids: ["b2"] });
    // be2: a grant for every bus (empty list) with no expiry set.
    seedEvent(db, "be2", { starts_at: "2027-02-01T08:00:00.000Z" });
    grant("g2", "be2", { expires_at: null });
    // Revoked, expired, a draft and an event long over give nothing.
    seedEvent(db, "be3");
    grant("g3", "be3", { revoked_at: "2027-01-20T10:00:00.000Z" });
    seedEvent(db, "be4");
    grant("g4", "be4", { expires_at: "2027-01-23T10:00:00.000Z" });
    seedEvent(db, "be5", { status: "draft" });
    grant("g5", "be5");
    seedBus(db, "b5", "Bus 5", {
      big_event_id: "be5",
      contact_user_id: "u-helper",
    });
    seedEvent(db, "be6", { ends_at: "2027-01-10T15:00:00.000Z" });
    grant("g6", "be6", { expires_at: null });
    seedBus(db, "b6", "Bus 6", {
      big_event_id: "be6",
      contact_user_id: "u-helper",
    });
    // Someone else's grant, and a room I'm the contact of.
    grant("g7", "be1", { user_id: "u-other" });
    db.seed(BIG_EVENT_TABLES.groups, {
      $id: "r1",
      big_event_id: "be3",
      contact_user_id: "u-helper",
      kind: "room",
      name: "Room 1",
    });

    const access = await checkinAccessFor({
      db: asDb(db),
      now: OUT_DAY,
      userId: "u-helper",
    });

    expect(access).toEqual([
      {
        bigEventId: "be1",
        busIds: ["b2", "b4"],
        expiresAt: new Date(Date.parse(END) + 86_400_000).toISOString(),
        name: "Vinterlekene be1",
        slug: "winter-games-be1",
      },
      {
        bigEventId: "be2",
        busIds: "all",
        expiresAt: new Date(Date.parse(END) + 86_400_000).toISOString(),
        name: "Vinterlekene be2",
        slug: "winter-games-be2",
      },
    ]);
    expect(maySeeBus(access, "be1", "b2")).toBe(true);
    expect(maySeeBus(access, "be1", "b4")).toBe(true);
    expect(maySeeBus(access, "be1", "b3")).toBe(false);
    expect(maySeeBus(access, "be2", "any-bus")).toBe(true);
    expect(maySeeBus(access, "be3", "b2")).toBe(false);
    expect(maySeeBus(access, "be5", "b5")).toBe(false);

    // A grant that runs out tomorrow gives that date; a contact's access
    // lasts to the end + 1 day, and the grant expires as set.
    grant("g8", "be4", {
      bus_ids: ["x"],
      expires_at: "2027-01-25T10:00:00.000Z",
    });
    const later = await checkinAccessFor({
      db: asDb(db),
      locale: "en",
      now: OUT_DAY,
      userId: "u-helper",
    });
    expect(later.find((a) => a.bigEventId === "be4")).toEqual({
      bigEventId: "be4",
      busIds: ["x"],
      expiresAt: "2027-01-25T10:00:00.000Z",
      name: "Winter Games be4",
      slug: "winter-games-be4",
    });
    const afterIt = await checkinAccessFor({
      db: asDb(db),
      now: new Date("2027-01-26T10:00:00.000Z"),
      userId: "u-helper",
    });
    expect(afterIt.map((a) => a.bigEventId)).toEqual(["be1", "be2"]);

    // A day after the end everyone's access is gone.
    const over = await checkinAccessFor({
      db: asDb(db),
      now: new Date(Date.parse(END) + 86_400_001),
      userId: "u-helper",
    });
    expect(over).toEqual([]);
    expect(
      await checkinAccessFor({ db: asDb(db), now: OUT_DAY, userId: "u-none" })
    ).toEqual([]);
  });
});
