import { beforeEach, describe, expect, it, vi } from "vitest";
import { signWebPassCode } from "../../utils/member-pass";
import { passSlot } from "../../utils/member-pass-slots";
import { BIG_EVENT_TABLES } from "../tables";
import type { BigEventCheckinRow, BigEventRow } from "../types";
import { asDb, FakeDb, OUT_DAY, SECRET, seedTrip } from "./test-db";

vi.mock("server-only", () => ({}));
const { tick } = await import("./tick");
const { scanForBus } = await import("./scan");

let db: FakeDb;
let event: BigEventRow;

const minutes = (n: number) => new Date(OUT_DAY.getTime() + n * 60_000);
const checkins = () => db.rows<BigEventCheckinRow>(BIG_EVENT_TABLES.checkins);

const tickAt = (
  now: Date,
  participantId: string,
  undo: boolean,
  busId = "b2"
) =>
  tick({
    busId,
    byUserId: "u-helper",
    db: asDb(db),
    event,
    leg: "out",
    now,
    participantId,
    undo,
  });

beforeEach(() => {
  db = new FakeDb();
  event = seedTrip(db);
});

describe("tick", () => {
  it("undo then scan counts once", async () => {
    // A mistaken tick…
    const ticked = await tickAt(minutes(1), "kari", false);
    expect(ticked).toEqual({
      onBoard: 1,
      person: {
        at: minutes(1).toISOString(),
        checkedIn: true,
        method: "manual",
        name: "Kari Nordmann",
        participantId: "kari",
        phone: "+4791000001",
        rodeOut: false,
      },
      total: 2,
    });
    // …is undone, and undoing again changes nothing…
    const undone = await tickAt(minutes(2), "kari", true);
    expect(undone).toMatchObject({
      onBoard: 0,
      person: { at: null, checkedIn: false, method: null },
    });
    await tickAt(minutes(3), "kari", true);
    expect(checkins()).toHaveLength(2);

    // …then the real scan counts her once.
    const answer = await scanForBus({
      busId: "b2",
      byUserId: "u-helper",
      code: signWebPassCode("u-kari", passSlot(minutes(4).getTime()), SECRET),
      db: asDb(db),
      event,
      leg: "out",
      now: minutes(4),
      secret: SECRET,
    });
    expect(answer).toMatchObject({ onBoard: 1, result: "ok", total: 2 });
    // A tick on someone already on board writes nothing.
    expect(await tickAt(minutes(5), "kari", false)).toMatchObject({
      onBoard: 1,
      person: { at: minutes(4).toISOString(), method: "scan" },
    });

    expect(
      checkins().map((row) => [row.action, row.method, row.by_user_id])
    ).toEqual([
      ["check_in", "manual", "u-helper"],
      ["undo", "manual", "u-helper"],
      ["check_in", "scan", "u-helper"],
    ]);
    expect(checkins().every((row) => row.group_id === "b2")).toBe(true);
  });

  it("refuses people who aren't seated on that bus and leg", async () => {
    expect(await tickAt(minutes(1), "per", false)).toEqual({
      error: "not_on_bus",
    });
    expect(await tickAt(minutes(1), "nils", false)).toEqual({
      error: "not_on_bus",
    });
    expect(await tickAt(minutes(1), "berit", false)).toEqual({
      error: "not_on_bus",
    });
    expect(await tickAt(minutes(1), "nobody", false)).toEqual({
      error: "not_on_bus",
    });
    expect(checkins()).toEqual([]);
  });
});
