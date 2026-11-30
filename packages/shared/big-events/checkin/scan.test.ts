import { beforeEach, describe, expect, it, vi } from "vitest";
import { signAppleWalletCode, signWebPassCode } from "../../utils/member-pass";
import { passSlot } from "../../utils/member-pass-slots";
import { BIG_EVENT_TABLES } from "../tables";
import type { BigEventCheckinRow, BigEventRow } from "../types";
import {
  asDb,
  FakeDb,
  OUT_DAY,
  SECRET,
  seat,
  seedPerson,
  seedTrip,
} from "./test-db";

vi.mock("server-only", () => ({}));
const { scanForBus } = await import("./scan");

const HOUR_MS = 3_600_000;
let db: FakeDb;
let event: BigEventRow;

const codeFor = (userId: string, at = OUT_DAY) =>
  signWebPassCode(userId, passSlot(at.getTime()), SECRET);

const scan = (
  code: string,
  extra: { busId?: string; leg?: "out" | "home"; now?: Date } = {}
) =>
  scanForBus({
    busId: extra.busId ?? "b2",
    byUserId: "u-helper",
    code,
    db: asDb(db),
    event,
    leg: extra.leg ?? "out",
    now: extra.now ?? OUT_DAY,
    secret: SECRET,
  });

const checkins = () => db.rows<BigEventCheckinRow>(BIG_EVENT_TABLES.checkins);

beforeEach(() => {
  db = new FakeDb();
  event = seedTrip(db);
});

describe("scanForBus", () => {
  it("a scan on the right bus checks in and counts", async () => {
    const answer = await scan(codeFor("u-kari"));

    expect(answer).toEqual({
      at: OUT_DAY.toISOString(),
      name: "Kari Nordmann",
      onBoard: 1,
      result: "ok",
      total: 2,
    });
    expect(checkins()).toEqual([
      expect.objectContaining({
        action: "check_in",
        at: OUT_DAY.toISOString(),
        big_event_id: "be1",
        by_user_id: "u-helper",
        group_id: "b2",
        leg: "out",
        method: "scan",
        participant_id: "kari",
      }),
    ]);
  });

  it("a second scan on the same leg is already on board", async () => {
    await scan(codeFor("u-kari"));
    const later = new Date(OUT_DAY.getTime() + 60_000);
    const again = await scan(codeFor("u-kari", later), { now: later });

    expect(again).toEqual({
      at: OUT_DAY.toISOString(),
      name: "Kari Nordmann",
      onBoard: 1,
      result: "already",
      total: 2,
    });
    expect(checkins()).toHaveLength(1);

    // The way home is its own leg.
    const home = await scan(codeFor("u-kari", later), {
      leg: "home",
      now: later,
    });
    expect(home).toMatchObject({ onBoard: 1, result: "ok", total: 2 });
    expect(checkins()).toHaveLength(2);
  });

  it("wrong bus names the right one", async () => {
    const answer = await scan(codeFor("u-per"));

    expect(answer).toEqual({
      busName: "Bus 4",
      name: "Per Olsen",
      onBoard: 0,
      result: "wrong_bus",
      total: 2,
    });
    expect(checkins()).toEqual([]);
  });

  it("not on the list and no bus", async () => {
    const stranger = await scan(codeFor("u-stranger"));
    expect(stranger).toEqual({ onBoard: 0, result: "not_on_list", total: 2 });

    // On another big event only: still not on this one's list.
    seedPerson(db, "elsewhere", "Eli", "Annen", {
      big_event_id: "be2",
      user_id: "u-eli",
    });
    expect(await scan(codeFor("u-eli"))).toMatchObject({
      result: "not_on_list",
    });

    // Nils has no seat; Siri's only seat is on another campus's bus.
    expect(await scan(codeFor("u-nils"))).toEqual({
      name: "Nils",
      onBoard: 0,
      result: "no_bus",
      total: 2,
    });
    seedPerson(db, "siri", "Siri", "Solberg", { campus_id: "2" });
    seat(db, "siri", "b2", ["out"]);
    expect(await scan(codeFor("u-siri"))).toMatchObject({
      name: "Siri Solberg",
      result: "no_bus",
    });
    expect(await scan(codeFor("u-siri"), { leg: "home" })).toMatchObject({
      result: "no_bus",
    });
    expect(checkins()).toEqual([]);
  });

  it("stale and expired passes say so", async () => {
    const hourAgo = new Date(OUT_DAY.getTime() - HOUR_MS);
    const yesterday = "2027-01-23";

    expect(await scan(codeFor("u-kari", hourAgo))).toEqual({
      onBoard: 0,
      result: "expired_pass",
      total: 2,
    });
    expect(
      await scan(signAppleWalletCode("u-kari", yesterday, SECRET))
    ).toMatchObject({ result: "expired_pass" });
    expect(await scan("not a pass")).toEqual({
      onBoard: 0,
      result: "invalid_pass",
      total: 2,
    });
    const forged = signWebPassCode(
      "u-kari",
      passSlot(OUT_DAY.getTime()),
      "another-secret-0123456789abcdef-xyz"
    );
    expect(await scan(forged)).toMatchObject({ result: "invalid_pass" });
    expect(checkins()).toEqual([]);

    // An Apple Wallet pass that hasn't expired works.
    expect(
      await scan(signAppleWalletCode("u-kari", "2027-12-31", SECRET))
    ).toMatchObject({ name: "Kari Nordmann", result: "ok" });
  });
});
