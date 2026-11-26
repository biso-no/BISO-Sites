import { describe, expect, test } from "bun:test";
import type { BigEventContentRow } from "@repo/shared/big-events/types";
import { moveSorts, nextSort, sortContentRows } from "./items";

const at = (id: string, sort: number | null) => ({ $id: id, sort });

describe("nextSort", () => {
  test("one past the highest of its kind, 0 for the first", () => {
    expect(nextSort([])).toBe(0);
    expect(nextSort([{ sort: 3 }, { sort: null }, { sort: 7 }])).toBe(8);
  });
});

describe("moveSorts", () => {
  const list = [at("c", 4), at("a", 1), at("b", 2)];

  test("swaps with the neighbour in that direction", () => {
    expect(moveSorts(list, "b", "up")).toEqual([
      { id: "b", sort: 1 },
      { id: "a", sort: 2 },
    ]);
    expect(moveSorts(list, "b", "down")).toEqual([
      { id: "b", sort: 4 },
      { id: "c", sort: 2 },
    ]);
  });

  test("nothing at either end or for an unknown id", () => {
    expect(moveSorts(list, "a", "up")).toEqual([]);
    expect(moveSorts(list, "c", "down")).toEqual([]);
    expect(moveSorts(list, "zz", "up")).toEqual([]);
  });

  test("equal neighbours are numbered afresh", () => {
    const tied = [at("a", 0), at("b", 0), at("c", 0)];
    expect(moveSorts(tied, "c", "up")).toEqual([
      { id: "c", sort: 1 },
      { id: "b", sort: 2 },
    ]);
  });
});

describe("sortContentRows", () => {
  test("kinds in order, programme by start, the rest by sort", () => {
    const row = (fields: Partial<BigEventContentRow>) =>
      fields as BigEventContentRow;
    const sorted = sortContentRows([
      row({ $id: "link", kind: "link", sort: 0 }),
      row({
        $id: "late",
        kind: "programme",
        sort: 0,
        starts_at: "2027-01-25T08:00:00.000Z",
      }),
      row({ $id: "two", kind: "checklist", sort: 2 }),
      row({
        $id: "early",
        kind: "programme",
        sort: 9,
        starts_at: "2027-01-24T08:00:00.000Z",
      }),
      row({ $id: "one", kind: "checklist", sort: 1 }),
    ]);
    expect(sorted.map((entry) => entry.$id)).toEqual([
      "early",
      "late",
      "one",
      "two",
      "link",
    ]);
  });
});
