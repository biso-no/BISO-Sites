import "server-only";

import type { BigEventContentRow } from "@repo/shared/big-events/types";
import {
  safeLinkUrl,
  sanitizeInfoHtml,
} from "@repo/shared/big-events/view/info-html";
import {
  descriptionBlocksToHtml,
  htmlToDescriptionBlocks,
} from "@/app/(portal)/_components/description-blocks";
import {
  CONTENT_LIMITS,
  CONTENT_TEXT_FIELDS,
  type ContentLang,
  type ContentTextField,
  otherLang,
  type ParsedContentSave,
} from "./schema";

/**
 * Turning a validated save into columns, and deciding whether the other
 * language is filled in the background (Stage 4 C2, "as for events"). Pure.
 *
 * A language counts as written by hand unless `auto_lang` names it. The
 * machine may fill a language only while it is empty or machine-filled, and
 * only from the hand-written one: never names, phones, emails or URLs, just
 * the kind's text fields (`CONTENT_TEXT_FIELDS`). Changing the
 * machine-filled language by hand, in either box, clears `auto_lang` so it
 * is never overwritten again.
 */

type Fields = readonly ContentTextField[];
/** One language's text fields; missing means empty. */
export type Texts = Partial<Record<ContentTextField, string>>;

/** A background fill: `to` from `from`, both as this save left them. */
export interface ContentFill {
  fields: Fields;
  from: ContentLang;
  /** `from`'s text: what is translated, and what must still be there. */
  source: Texts;
  /** `to`'s text now: the fill writes only while it still says this. */
  target: Texts;
  to: ContentLang;
}

export interface ContentSavePlan {
  /** The columns to write, besides `big_event_id`, `kind`, `sort` and `updated_by`. */
  columns: Record<string, unknown>;
  fill: ContentFill | null;
}

/** Info bodies are HTML (C3): reduced to the allowlist; the rest is text. */
function cleanText(field: ContentTextField, value: string): string {
  const trimmed = value.trim();
  return field === "body" ? sanitizeInfoHtml(trimmed) : trimmed;
}

function cleanTexts(values: Texts, fields: Fields): Texts {
  return Object.fromEntries(
    fields.map((field) => [field, cleanText(field, values[field] ?? "")])
  );
}

/**
 * Model output for `fields`: cleaned like a save (HTML sanitized) and cut
 * to the column's length.
 */
export function machineTexts(
  translated: Record<string, string>,
  fields: Fields
): Texts {
  return Object.fromEntries(
    fields.map((field) => {
      const cut = (translated[field] ?? "")
        .trim()
        .slice(0, CONTENT_LIMITS[field]);
      return [field, cleanText(field, cut)];
    })
  );
}

export function textsOf(
  row: Partial<BigEventContentRow> | null,
  lang: ContentLang,
  fields: Fields
): Texts {
  return Object.fromEntries(
    fields.map((field) => [field, row?.[`${field}_${lang}`] ?? ""])
  );
}

/**
 * A field as the organizer sees it. Info bodies are edited in the
 * `DescriptionBlockEditor`, which writes its own HTML (text blocks and
 * media only), so two bodies it shows alike are the same text.
 */
function comparable(
  field: ContentTextField,
  value: string | undefined
): string {
  const text = value?.trim() ?? "";
  return field === "body"
    ? descriptionBlocksToHtml(htmlToDescriptionBlocks(text))
    : text;
}

export function sameTexts(a: Texts, b: Texts, fields: Fields): boolean {
  return fields.every(
    (field) => comparable(field, a[field]) === comparable(field, b[field])
  );
}

const isBlank = (texts: Texts, fields: Fields): boolean =>
  fields.every((field) => comparable(field, texts[field]) === "");

/** `texts` as `<field>_<lang>` columns; empty text is stored as null. */
export function textColumns(
  texts: Texts,
  lang: ContentLang,
  fields: Fields
): Record<string, string | null> {
  return Object.fromEntries(
    fields.map((field) => [`${field}_${lang}`, texts[field] || null])
  );
}

/** The columns that have one value for both languages; null on an unsafe link. */
function kindColumns(input: ParsedContentSave): Record<string, unknown> | null {
  switch (input.kind) {
    case "programme":
      return { ends_at: input.ends_at ?? null, starts_at: input.starts_at };
    case "contact":
      return {
        email: input.email || null,
        emergency: input.emergency,
        name: input.name,
        phone: input.phone || null,
      };
    case "link": {
      const url = safeLinkUrl(input.url);
      return url ? { url } : null;
    }
    default:
      return {};
  }
}

/**
 * Which language, if any, the machine fills after this save: the other
 * language first, else the organizer's own (when only the other has text).
 */
function pickFill(
  texts: Record<ContentLang, Texts>,
  changed: Record<ContentLang, boolean>,
  auto: ContentLang | null,
  order: [ContentLang, ContentLang],
  fields: Fields
): ContentFill | null {
  for (const to of order) {
    const from = otherLang(to);
    const fillable =
      auto === to || (auto === null && isBlank(texts[to], fields));
    const worthIt =
      !isBlank(texts[from], fields) &&
      (changed[from] || isBlank(texts[to], fields));
    if (fillable && worthIt && !changed[to]) {
      return { fields, from, source: texts[from], target: texts[to], to };
    }
  }
  return null;
}

/**
 * The columns a validated save writes over `stored` (null for a new item),
 * and the background fill it asks for. Null when the input can't be stored
 * safely (a link the view couldn't follow).
 */
export function planContentSave(
  input: ParsedContentSave,
  stored: BigEventContentRow | null
): ContentSavePlan | null {
  const kindValues = kindColumns(input);
  if (kindValues === null) {
    return null;
  }
  const fields: Fields = CONTENT_TEXT_FIELDS[input.kind];
  const lang = input.lang;
  const other = otherLang(lang);
  const own = cleanTexts(input, fields);
  const storedOwn = textsOf(stored, lang, fields);
  const storedOther = textsOf(stored, other, fields);
  const sentOther = input.other ? cleanTexts(input.other, fields) : null;
  // The other language counts as edited only when it differs from what's stored.
  const otherEdited =
    sentOther !== null && !sameTexts(sentOther, storedOther, fields);

  const texts = {
    [lang]: own,
    [other]: otherEdited && sentOther ? sentOther : storedOther,
  } as Record<ContentLang, Texts>;
  const changed = {
    [lang]: !sameTexts(own, storedOwn, fields),
    [other]: otherEdited,
  } as Record<ContentLang, boolean>;
  const storedAuto = stored?.auto_lang ?? null;
  // A hand edit of the machine-filled language makes it hand-written.
  const auto = storedAuto !== null && changed[storedAuto] ? null : storedAuto;

  // Each language is written when it changed, and both on create.
  const write = (language: ContentLang) =>
    changed[language] || stored === null
      ? textColumns(texts[language], language, fields)
      : {};
  // The mark likewise: rewriting the value read could undo a background
  // fill that landed after the read, marking machine text as hand-written.
  const mark =
    stored === null || auto !== storedAuto ? { auto_lang: auto } : {};
  return {
    columns: {
      ...write(lang),
      ...write(other),
      ...kindValues,
      ...mark,
    },
    fill: pickFill(texts, changed, auto, [other, lang], fields),
  };
}
