import { CONTENT_KINDS } from "@repo/shared/big-events/tables";
import type { BigEventContentRow } from "@repo/shared/big-events/types";

/**
 * A content item as the Content tab sees it: the row's own text and fields
 * in both languages, never who saved it or Appwrite's internals.
 * Client-safe.
 */
export type ContentItem = { id: string } & Pick<
  BigEventContentRow,
  | "auto_lang"
  | "body_en"
  | "body_no"
  | "email"
  | "emergency"
  | "ends_at"
  | "kind"
  | "name"
  | "note_en"
  | "note_no"
  | "phone"
  | "place_en"
  | "place_no"
  | "sort"
  | "starts_at"
  | "title_en"
  | "title_no"
  | "url"
>;

export function toContentItem(row: BigEventContentRow): ContentItem {
  return {
    auto_lang: row.auto_lang ?? null,
    body_en: row.body_en ?? null,
    body_no: row.body_no ?? null,
    email: row.email ?? null,
    emergency: row.emergency ?? null,
    ends_at: row.ends_at ?? null,
    id: row.$id,
    kind: row.kind,
    name: row.name ?? null,
    note_en: row.note_en ?? null,
    note_no: row.note_no ?? null,
    phone: row.phone ?? null,
    place_en: row.place_en ?? null,
    place_no: row.place_no ?? null,
    sort: row.sort ?? null,
    starts_at: row.starts_at ?? null,
    title_en: row.title_en ?? null,
    title_no: row.title_no ?? null,
    url: row.url ?? null,
  };
}

type Ordered = Pick<BigEventContentRow, "$id" | "sort">;

/** The order the organizers set (`sort`), ties by id, as the view shows it. */
export const bySort = (a: Ordered, b: Ordered): number =>
  (a.sort ?? 0) - (b.sort ?? 0) || a.$id.localeCompare(b.$id);

const byStart = (
  a: Pick<BigEventContentRow, "$id" | "starts_at">,
  b: Pick<BigEventContentRow, "$id" | "starts_at">
): number =>
  Date.parse(a.starts_at ?? "") - Date.parse(b.starts_at ?? "") ||
  a.$id.localeCompare(b.$id);

/** Rows grouped by kind (C1 order), programme by start, the rest by `sort`. */
export function sortContentRows(
  rows: BigEventContentRow[]
): BigEventContentRow[] {
  return CONTENT_KINDS.flatMap((kind) =>
    rows
      .filter((row) => row.kind === kind)
      .sort(kind === "programme" ? byStart : bySort)
  );
}

/** Where a new item goes: after the last of its kind. */
export function nextSort(siblings: Pick<BigEventContentRow, "sort">[]): number {
  if (siblings.length === 0) {
    return 0;
  }
  return Math.max(...siblings.map((row) => row.sort ?? 0)) + 1;
}

export type MoveDirection = "up" | "down";

/**
 * The `sort` writes that move `id` one place among its `siblings` (same big
 * event and kind): it swaps with its neighbour. Neighbours with the same
 * `sort` can't swap, so then the whole list is numbered afresh. Nothing to
 * write at either end.
 */
export function moveSorts(
  siblings: Ordered[],
  id: string,
  direction: MoveDirection
): { id: string; sort: number }[] {
  const ordered = [...siblings].sort(bySort);
  const at = ordered.findIndex((row) => row.$id === id);
  const to = direction === "up" ? at - 1 : at + 1;
  const moving = ordered[at];
  const neighbour = ordered[to];
  if (!(moving && neighbour)) {
    return [];
  }
  const movingSort = moving.sort ?? 0;
  const neighbourSort = neighbour.sort ?? 0;
  if (movingSort !== neighbourSort) {
    return [
      { id: moving.$id, sort: neighbourSort },
      { id: neighbour.$id, sort: movingSort },
    ];
  }
  ordered[at] = neighbour;
  ordered[to] = moving;
  return ordered.flatMap((row, index) =>
    (row.sort ?? 0) === index ? [] : [{ id: row.$id, sort: index }]
  );
}
