import {
  formatOsloDate,
  formatOsloTime,
  receiptDateInOslo,
} from "@repo/shared/utils/oslo-time";
import type { ContentItem } from "@/lib/big-events/content/items";
import {
  type ContentLang,
  type ContentTextField,
  otherLang,
} from "@/lib/big-events/content/schema";

/**
 * How the Content tab writes items in its lists: in the admin's language,
 * falling back to the other one while the background fill hasn't run yet.
 * Every time is Oslo time. Pure and client-safe.
 */

/** An item's text in `lang`, else in the other language, else empty. */
export function textIn(
  item: ContentItem,
  field: ContentTextField,
  lang: ContentLang
): string {
  const own = item[`${field}_${lang}`];
  return own || item[`${field}_${otherLang(lang)}`] || "";
}

/** What an item is called in buttons and the delete question. */
export function itemName(item: ContentItem, lang: ContentLang): string {
  if (item.kind === "contact") {
    return item.name ?? "";
  }
  const title = textIn(item, "title", lang);
  return item.kind === "link" ? title || (item.url ?? "") : title;
}

const intlTag = (lang: ContentLang) => (lang === "no" ? "nb-NO" : "en-GB");

/** `Sunday 24 January` / `Søndag 24. januar`: a programme day's heading. */
export function osloDayHeading(iso: string, lang: ContentLang): string {
  const day =
    formatOsloDate(
      iso,
      { day: "numeric", month: "long", weekday: "long" },
      intlTag(lang)
    ) ?? "";
  return day.charAt(0).toLocaleUpperCase(intlTag(lang)) + day.slice(1);
}

/** `14:00` or `14:00–16:00`, in Oslo time. */
export function programmeTime(item: ContentItem): string {
  const start = formatOsloTime(item.starts_at) ?? "";
  const end = formatOsloTime(item.ends_at);
  return end ? `${start}–${end}` : start;
}

export interface ProgrammeDay {
  /** The Oslo calendar day, `YYYY-MM-DD`. */
  day: string;
  heading: string;
  items: ContentItem[];
}

/** Programme items (already in start order) grouped by their Oslo day. */
export function programmeDays(
  items: ContentItem[],
  lang: ContentLang
): ProgrammeDay[] {
  const days: ProgrammeDay[] = [];
  for (const item of items) {
    const day = receiptDateInOslo(item.starts_at) ?? "";
    const last = days.at(-1);
    if (last?.day === day) {
      last.items.push(item);
    } else {
      days.push({
        day,
        heading: item.starts_at ? osloDayHeading(item.starts_at, lang) : "",
        items: [item],
      });
    }
  }
  return days;
}

export type RefusalKey = "failed" | "invalid" | "no_access" | "not_found";

/** A refusal code from the content actions, as the copy key to show. */
export function refusalKey(error: unknown): RefusalKey {
  return error === "invalid" || error === "no_access" || error === "not_found"
    ? error
    : "failed";
}
