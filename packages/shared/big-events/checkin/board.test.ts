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
const { checkinBoard } = await import("./board");

let db: FakeDb;
let event: BigEventRow;

beforeEach(() => {
  db = new FakeDb();
  event = seedTrip(db);
});

describe("checkinBoard", () => {
  it("the board counts every bus and leg", async () => {
    seedBus(db, "b10", "Bus 10");
    seedPerson(db, "tor", "Tor", "Ti");
    seat(db, "tor", "b10", ["out"]);
    // Kari boarded out, Ola boarded out and was undone, Per boarded Bus 4
    // out and home, Berit boarded Bus 9 out.
    seedCheckin(db, "c1", {
      at: "2027-01-24T07:10:00.000Z",
      group_id: "b2",
      leg: "out",
      participant_id: "kari",
    });
    seedCheckin(db, "c2", {
      at: "2027-01-24T07:11:00.000Z",
      group_id: "b2",
      leg: "out",
      participant_id: "ola",
    });
    seedCheckin(db, "c3", {
      action: "undo",
      at: "2027-01-24T07:12:00.000Z",
      group_id: "b2",
      leg: "out",
      method: "manual",
      participant_id: "ola",
    });
    seedCheckin(db, "c4", {
      at: "2027-01-24T07:13:00.000Z",
      group_id: "b4",
      leg: "out",
      participant_id: "per",
    });
    seedCheckin(db, "c5", {
      at: "2027-01-27T10:30:00.000Z",
      group_id: "b4",
      leg: "home",
      participant_id: "per",
    });
    seedCheckin(db, "c6", {
      at: "2027-01-24T07:14:00.000Z",
      group_id: "b9",
      leg: "out",
      participant_id: "berit",
    });

    const board = await checkinBoard({ busIds: "all", db: asDb(db), event });

    const ola = {
      name: "Ola Hansen",
      participantId: "ola",
      phone: "+4791000002",
      rodeOut: false,
    };
    const kari = {
      name: "Kari Nordmann",
      participantId: "kari",
      phone: "+4791000001",
      rodeOut: false,
    };
    expect(board).toEqual({
      buses: [
        {
          campusId: "1",
          id: "b2",
          legs: {
            home: {
              // Kari rode out; Ola's out check-in was undone.
              missing: [{ ...kari, rodeOut: true }, ola],
              onBoard: 0,
              onBoardPeople: [],
              total: 2,
            },
            out: {
              missing: [ola],
              onBoard: 1,
              onBoardPeople: [
                {
                  at: "2027-01-24T07:10:00.000Z",
                  method: "scan",
                  name: "Kari Nordmann",
                  participantId: "kari",
                },
              ],
              total: 2,
            },
          },
          name: "Bus 2",
        },
        {
          campusId: "1",
          id: "b4",
          legs: {
            home: {
              missing: [],
              onBoard: 1,
              onBoardPeople: [
                {
                  at: "2027-01-27T10:30:00.000Z",
                  method: "scan",
                  name: "Per Olsen",
                  participantId: "per",
                },
              ],
              total: 1,
            },
            out: {
              missing: [],
              onBoard: 1,
              onBoardPeople: [
                {
                  at: "2027-01-24T07:13:00.000Z",
                  method: "scan",
                  name: "Per Olsen",
                  participantId: "per",
                },
              ],
              total: 1,
            },
          },
          name: "Bus 4",
        },
        {
          campusId: "2",
          id: "b9",
          legs: {
            home: {
              missing: [
                {
                  name: "Berit Bergensen",
                  participantId: "berit",
                  phone: "+47 berit",
                  rodeOut: true,
                },
              ],
              onBoard: 0,
              onBoardPeople: [],
              total: 1,
            },
            out: {
              missing: [],
              onBoard: 1,
              onBoardPeople: [
                {
                  at: "2027-01-24T07:14:00.000Z",
                  method: "scan",
                  name: "Berit Bergensen",
                  participantId: "berit",
                },
              ],
              total: 1,
            },
          },
          name: "Bus 9",
        },
        {
          campusId: "1",
          id: "b10",
          legs: {
            home: { missing: [], onBoard: 0, onBoardPeople: [], total: 0 },
            out: {
              missing: [
                {
                  name: "Tor Ti",
                  participantId: "tor",
                  phone: "+47 tor",
                  rodeOut: false,
                },
              ],
              onBoard: 0,
              onBoardPeople: [],
              total: 1,
            },
          },
          name: "Bus 10",
        },
      ],
    });

    // Only the buses asked for; an unknown id gives nothing.
    const some = await checkinBoard({
      busIds: ["b4", "nope"],
      db: asDb(db),
      event,
    });
    expect(some.buses.map((bus) => bus.id)).toEqual(["b4"]);
  });

  it("lists who is on board by name, for Undo", async () => {
    // Ola is ticked in by hand first, Kari scanned a minute later.
    seedCheckin(db, "c1", {
      at: "2027-01-27T10:00:00.000Z",
      group_id: "b2",
      leg: "home",
      method: "manual",
      participant_id: "ola",
    });
    seedCheckin(db, "c2", {
      at: "2027-01-27T10:01:00.000Z",
      group_id: "b2",
      leg: "home",
      participant_id: "kari",
    });

    const board = await checkinBoard({ busIds: ["b2"], db: asDb(db), event });

    expect(board.buses[0]?.legs.home.onBoardPeople).toEqual([
      {
        at: "2027-01-27T10:01:00.000Z",
        method: "scan",
        name: "Kari Nordmann",
        participantId: "kari",
      },
      {
        at: "2027-01-27T10:00:00.000Z",
        method: "manual",
        name: "Ola Hansen",
        participantId: "ola",
      },
    ]);
    expect(board.buses[0]?.legs.out.onBoardPeople).toEqual([]);
  });
  it("on the way home, people who rode out are missing first", async () => {
    // Ola rode out on Bus 2; Kari never checked in on the way out.
    seedCheckin(db, "c1", {
      at: "2027-01-24T07:10:00.000Z",
      group_id: "b2",
      leg: "out",
      participant_id: "ola",
    });

    const board = await checkinBoard({ busIds: ["b2"], db: asDb(db), event });

    expect(board.buses[0]?.legs.home.missing).toEqual([
      {
        name: "Ola Hansen",
        participantId: "ola",
        phone: "+4791000002",
        rodeOut: true,
      },
      {
        name: "Kari Nordmann",
        participantId: "kari",
        phone: "+4791000001",
        rodeOut: false,
      },
    ]);
    // The way out never flags anyone.
    expect(
      board.buses[0]?.legs.out.missing.map((person) => person.rodeOut)
    ).toEqual([false]);
  });

  it("counts a bus with more than 100 seats", async () => {
    const extra = 120;
    const boarded = 101;
    for (let n = 0; n < extra; n += 1) {
      const id = `p${String(n).padStart(3, "0")}`;
      seedPerson(db, id, "Person", id);
      seat(db, id, "b2", ["out"]);
      if (n < boarded) {
        seedCheckin(db, `c-${id}`, {
          at: "2027-01-24T07:10:00.000Z",
          group_id: "b2",
          leg: "out",
          participant_id: id,
        });
      }
    }

    const board = await checkinBoard({ busIds: ["b2"], db: asDb(db), event });

    // Kari and Ola ride Bus 2 too; neither has checked in.
    const out = board.buses[0]?.legs.out;
    expect(out?.total).toBe(extra + 2);
    expect(out?.onBoard).toBe(boarded);
    expect(out?.onBoardPeople).toHaveLength(boarded);
    expect(out?.missing).toHaveLength(extra - boarded + 2);
  });
});
