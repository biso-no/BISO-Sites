import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BigEventRow } from "../types";
import {
  asDb,
  FakeDb,
  seat,
  seedBus,
  seedCheckin,
  seedPerson,
  seedTrip,
} from "./test-db";

vi.mock("server-only", () => ({}));
const { busList } = await import("./bus-list");
const { checkinBoard } = await import("./board");
const { tick } = await import("./tick");

let db: FakeDb;
let event: BigEventRow;

beforeEach(() => {
  db = new FakeDb();
  event = seedTrip(db);
});

const listOf = (busId: string, leg: "out" | "home") =>
  busList({ busId, db: asDb(db), event, leg, locale: "no" });

describe("busList", () => {
  it("the home list flags people who rode out", async () => {
    seedPerson(db, "aase", "Åse", "Ås");
    seat(db, "aase", "b2");
    seedCheckin(db, "c1", {
      at: "2027-01-24T07:10:00.000Z",
      group_id: "b2",
      leg: "out",
      participant_id: "kari",
    });
    seedCheckin(db, "c2", {
      at: "2027-01-24T07:12:00.000Z",
      group_id: "b2",
      leg: "out",
      participant_id: "aase",
    });
    seedCheckin(db, "c3", {
      at: "2027-01-27T10:40:00.000Z",
      group_id: "b2",
      leg: "home",
      method: "manual",
      participant_id: "aase",
    });

    const home = await listOf("b2", "home");
    expect(home).toEqual({
      bus: {
        departsAt: "2027-01-27T11:00:00.000Z",
        id: "b2",
        leg: "home",
        name: "Bus 2",
      },
      onBoard: 1,
      people: [
        // Not on board first, by name; then the people on board.
        {
          at: null,
          checkedIn: false,
          method: null,
          name: "Kari Nordmann",
          participantId: "kari",
          phone: "+4791000001",
          rodeOut: true,
        },
        {
          at: null,
          checkedIn: false,
          method: null,
          name: "Ola Hansen",
          participantId: "ola",
          phone: "+4791000002",
          rodeOut: false,
        },
        {
          at: "2027-01-27T10:40:00.000Z",
          checkedIn: true,
          method: "manual",
          name: "Åse Ås",
          participantId: "aase",
          phone: "+47 aase",
          rodeOut: true,
        },
      ],
      total: 3,
    });

    const out = await listOf("b2", "out");
    expect(out.bus).toMatchObject({ departsAt: "2027-01-24T07:30:00.000Z" });
    expect(out.people.map((p) => [p.name, p.checkedIn, p.rodeOut])).toEqual([
      ["Ola Hansen", false, false],
      ["Kari Nordmann", true, false],
      ["Åse Ås", true, false],
    ]);
  });

  it("another campus's bus seat doesn't count", async () => {
    // Berit (campus 2) has a stray seat on Bus 2 (campus 1); a person and a
    // bus without a campus match each other.
    seedBus(db, "b0", "Bus 0", { campus_id: null });
    seedPerson(db, "nora", "Nora", "Nomad", { campus_id: null });
    seat(db, "nora", "b0");
    seat(db, "kari", "b0", ["out"]);

    const out = await listOf("b2", "out");
    expect(out.total).toBe(2);
    expect(out.people.map((p) => p.participantId)).toEqual(["kari", "ola"]);
    expect(
      (await listOf("b0", "out")).people.map((p) => p.participantId)
    ).toEqual(["nora"]);
    expect(
      await tick({
        busId: "b2",
        byUserId: "u-helper",
        db: asDb(db),
        event,
        leg: "out",
        now: new Date("2027-01-24T07:00:00.000Z"),
        participantId: "berit",
        undo: false,
      })
    ).toEqual({ error: "not_on_bus" });

    const board = await checkinBoard({
      busIds: ["b2", "b9"],
      db: asDb(db),
      event,
    });
    expect(
      board.buses.map((bus) => [
        bus.id,
        bus.legs.out.total,
        bus.legs.home.total,
      ])
    ).toEqual([
      ["b2", 2, 2],
      ["b9", 1, 1],
    ]);
  });
});
