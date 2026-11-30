/**
 * Test-only: the in-memory Appwrite fake from `view/load.test.ts` (it
 * honours `Query.select` and the 100-value limit), with `createRow`, plus a
 * small trip to check people in on.
 */

import type { TablesDB } from "@repo/api";
import { BIG_EVENT_TABLES } from "../tables";
import type { BigEventCheckinRow, BigEventRow } from "../types";

export type Row = Record<string, unknown> & { $id: string };
interface ParsedQuery {
  attribute?: string;
  method: string;
  values?: unknown[];
}

const T = BIG_EVENT_TABLES;
const SEEDED = "2027-01-01T12:00:00.000Z";

export const SECRET = "test-member-pass-secret-0123456789abcdef";
export const START = "2027-01-24T08:00:00.000Z";
export const END = "2027-01-27T15:00:00.000Z";
/** The morning the buses leave. */
export const OUT_DAY = new Date("2027-01-24T07:00:00.000Z");
export const HOME_DAY = new Date("2027-01-27T10:00:00.000Z");

function matches(row: Row, query: ParsedQuery): boolean {
  const value = query.attribute ? row[query.attribute] : undefined;
  switch (query.method) {
    case "equal":
      return (query.values ?? []).includes(value);
    case "isNull":
      return value === null || value === undefined;
    case "limit":
    case "cursorAfter":
    case "select":
      return true;
    default:
      throw new Error(`fake db: unsupported query ${query.method}`);
  }
}

/** Only the selected columns come back, as Appwrite does. */
function project(row: Row, select: ParsedQuery | undefined): Row {
  if (!select) {
    return row;
  }
  const keys = (select.values ?? []) as string[];
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => key === "$id" || keys.includes(key))
  ) as Row;
}

export class FakeDb {
  readonly tables = new Map<string, Map<string, Row>>();

  table(name: string): Map<string, Row> {
    let table = this.tables.get(name);
    if (!table) {
      table = new Map();
      this.tables.set(name, table);
    }
    return table;
  }

  rows<R>(name: string): R[] {
    return [...this.table(name).values()] as unknown as R[];
  }

  seed(name: string, row: Row): void {
    this.table(name).set(row.$id, {
      $createdAt: SEEDED,
      $updatedAt: SEEDED,
      ...row,
    });
  }

  getRow<R>(_db: string, table: string, id: string): Promise<R> {
    const row = this.table(table).get(id);
    return row
      ? Promise.resolve(structuredClone(row) as unknown as R)
      : Promise.reject(
          Object.assign(new Error("Row not found"), { code: 404 })
        );
  }

  listRows<R>(
    _db: string,
    table: string,
    queries: string[] = []
  ): Promise<{ rows: R[]; total: number }> {
    const parsed = queries.map((q) => JSON.parse(q) as ParsedQuery);
    if (parsed.some((q) => (q.values?.length ?? 0) > 100)) {
      return Promise.reject(new Error("Query values limit exceeded"));
    }
    let rows = [...this.table(table).values()].filter((row) =>
      parsed.every((q) => matches(row, q))
    );
    const total = rows.length;
    const cursor = parsed.find((q) => q.method === "cursorAfter");
    if (cursor) {
      const index = rows.findIndex((row) => row.$id === cursor.values?.[0]);
      rows = rows.slice(index + 1);
    }
    const limit = parsed.find((q) => q.method === "limit");
    const select = parsed.find((q) => q.method === "select");
    rows = rows
      .slice(0, (limit?.values?.[0] as number | undefined) ?? 25)
      .map((row) => project(row, select));
    return Promise.resolve({
      rows: structuredClone(rows) as unknown as R[],
      total,
    });
  }

  createRow(
    _db: string,
    table: string,
    id: string,
    data: Record<string, unknown>
  ): Promise<Row> {
    if (this.table(table).has(id)) {
      return Promise.reject(
        Object.assign(new Error("Row already exists"), { code: 409 })
      );
    }
    this.seed(table, { $id: id, ...data });
    return Promise.resolve(structuredClone(this.table(table).get(id) as Row));
  }
}

export const asDb = (db: FakeDb) => db as unknown as TablesDB;

export function seedEvent(db: FakeDb, id: string, extra: Partial<Row> = {}) {
  db.seed(T.events, {
    $id: id,
    bus_lists_published_at: "2027-01-10T12:00:00.000Z",
    campus_id: "1",
    ends_at: END,
    name_en: `Winter Games ${id}`,
    name_no: `Vinterlekene ${id}`,
    slug: `winter-games-${id}`,
    starts_at: START,
    status: "published",
    travel_enabled: true,
    ...extra,
  });
}

export function seedBus(
  db: FakeDb,
  id: string,
  name: string,
  extra: Partial<Row> = {}
) {
  db.seed(T.groups, {
    $id: id,
    big_event_id: "be1",
    campus_id: "1",
    contact_user_id: null,
    home_departs_at: "2027-01-27T11:00:00.000Z",
    kind: "bus",
    name,
    out_departs_at: "2027-01-24T07:30:00.000Z",
    ...extra,
  });
}

export function seedPerson(
  db: FakeDb,
  id: string,
  first: string,
  last: string | null,
  extra: Partial<Row> = {}
) {
  db.seed(T.participants, {
    $id: id,
    big_event_id: "be1",
    campus_id: "1",
    first_name: first,
    last_name: last,
    phone: `+47 ${id}`,
    user_id: `u-${id}`,
    ...extra,
  });
}

/** A seat on `busId` for each of `legs`. */
export function seat(
  db: FakeDb,
  participantId: string,
  busId: string,
  legs: ("out" | "home")[] = ["out", "home"]
) {
  for (const leg of legs) {
    db.seed(T.groupMembers, {
      $id: `m-${participantId}-${busId}-${leg}`,
      big_event_id: "be1",
      group_id: busId,
      leg,
      participant_id: participantId,
    });
  }
}

export function seedCheckin(
  db: FakeDb,
  id: string,
  row: Partial<BigEventCheckinRow> &
    Pick<BigEventCheckinRow, "participant_id" | "group_id" | "leg" | "at">
) {
  db.seed(T.checkins, {
    $id: id,
    action: "check_in",
    big_event_id: "be1",
    by_user_id: "u-helper",
    method: "scan",
    ...row,
  });
}

/**
 * Big event `be1` (campus 1): Bus 2 and Bus 4 from campus 1, Bus 9 from
 * campus 2. Kari and Ola ride Bus 2 both ways, Per rides Bus 4, Nils has no
 * bus, and Berit (campus 2) has a stray seat on Bus 2 and a real one on
 * Bus 9.
 */
export function seedTrip(db: FakeDb): BigEventRow {
  seedEvent(db, "be1");
  seedBus(db, "b2", "Bus 2");
  seedBus(db, "b4", "Bus 4");
  seedBus(db, "b9", "Bus 9", { campus_id: "2" });
  seedPerson(db, "kari", "Kari", "Nordmann", { phone: "+4791000001" });
  seedPerson(db, "ola", "Ola", "Hansen", { phone: "+4791000002" });
  seedPerson(db, "per", "Per", "Olsen");
  seedPerson(db, "nils", "Nils", null);
  seedPerson(db, "berit", "Berit", "Bergensen", { campus_id: "2" });
  seat(db, "kari", "b2");
  seat(db, "ola", "b2");
  seat(db, "per", "b4");
  seat(db, "berit", "b2", ["out"]);
  seat(db, "berit", "b9");
  return db.table(T.events).get("be1") as unknown as BigEventRow;
}
