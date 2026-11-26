import "server-only";

import { Query } from "@repo/api";
import { BIG_EVENT_TABLES } from "@repo/shared/big-events/tables";
import type { BigEventContentRow } from "@repo/shared/big-events/types";
import type { AdminDb } from "@/lib/big-events/action-helpers";
import { listAllRows } from "@/lib/big-events/list-rows";
import type { TranslateContentFieldsInput } from "@/lib/content-translation.server";
import {
  type ContentFill,
  machineTexts,
  sameTexts,
  textColumns,
  textsOf,
} from "./texts";

/** Reads and the background fill for `big_event_content`. Plain module. */

const DATABASE_ID = "app";
const CONTENT = BIG_EVENT_TABLES.content;

export async function readContent(
  db: AdminDb,
  id: string
): Promise<BigEventContentRow | null> {
  const { rows } = await db.listRows<BigEventContentRow>(DATABASE_ID, CONTENT, [
    Query.equal("$id", [id]),
    Query.limit(1),
  ]);
  return rows[0] ?? null;
}

/** Every item of a big event, optionally only one kind. */
export async function listEventContent(
  db: AdminDb,
  bigEventId: string,
  kind?: BigEventContentRow["kind"]
): Promise<BigEventContentRow[]> {
  return await listAllRows<BigEventContentRow>(db, CONTENT, [
    Query.equal("big_event_id", [bigEventId]),
    ...(kind ? [Query.equal("kind", [kind])] : []),
  ]);
}

export type TranslateFields = (
  input: TranslateContentFieldsInput
) => Promise<Record<string, string>>;

/**
 * Runs after the response (C2): translates the fill's source, then reads the
 * row again and writes the other language with `auto_lang` only while both
 * languages still say what the save left. A newer save or a hand edit in
 * the meantime wins. Answers whether it wrote.
 */
export async function fillContentLanguage(
  db: AdminDb,
  translate: TranslateFields,
  rowId: string,
  fill: ContentFill
): Promise<boolean> {
  const translated = await translate({
    contentType: "big_event_content",
    fields: fill.fields.map((field) => ({
      format: field === "body" ? "html" : "plain",
      key: field,
      value: fill.source[field] ?? "",
    })),
    sourceLocale: fill.from,
    targetLocale: fill.to,
  });
  const current = await readContent(db, rowId);
  if (
    !(
      current &&
      sameTexts(
        textsOf(current, fill.from, fill.fields),
        fill.source,
        fill.fields
      ) &&
      sameTexts(
        textsOf(current, fill.to, fill.fields),
        fill.target,
        fill.fields
      )
    )
  ) {
    return false;
  }
  await db.updateRow(DATABASE_ID, CONTENT, rowId, {
    ...textColumns(machineTexts(translated, fill.fields), fill.to, fill.fields),
    auto_lang: fill.to,
  });
  return true;
}
