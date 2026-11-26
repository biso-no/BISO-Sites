import {
  formatOsloDate,
  formatOsloTime,
  OSLO_TIME_ZONE,
  receiptDateInOslo,
} from "@repo/shared/utils/oslo-time";

/**
 * Times and lists for the big event screen. Every time is Oslo wall-clock
 * time, whatever timezone the server or browser runs in.
 */
export type ScreenLocale = "no" | "en";

const intlLocale = (locale: ScreenLocale) =>
  locale === "no" ? "nb-NO" : "en-GB";

/** `14:00`. */
export function osloTime(iso: string): string {
  return formatOsloTime(iso) ?? "";
}

/** `Fri 24 Jan, 14:00`. */
export function osloDayAndTime(iso: string, locale: ScreenLocale): string {
  const day = formatOsloDate(
    iso,
    { day: "numeric", month: "short", weekday: "short" },
    intlLocale(locale)
  );
  const time = formatOsloTime(iso);
  return [day, time].filter(Boolean).join(", ");
}

/** `Saturday 25 January`: a programme day's heading. */
export function osloDayHeading(iso: string, locale: ScreenLocale): string {
  return (
    formatOsloDate(
      iso,
      { day: "numeric", month: "long", weekday: "long" },
      intlLocale(locale)
    ) ?? ""
  );
}

/** `Sun 24 – Wed 27 January`. */
export function osloDateRange(
  startIso: string,
  endIso: string,
  locale: ScreenLocale
): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "long",
    timeZone: OSLO_TIME_ZONE,
    weekday: "short",
  }).formatRange(start, end);
}

/** The Oslo calendar day (`YYYY-MM-DD`), to group the programme by. */
export function osloDay(iso: string): string {
  return receiptDateInOslo(iso) ?? "";
}

/** `Ingrid, Ola and Sander` / `Ingrid, Ola og Sander`. */
export function nameList(names: string[], locale: ScreenLocale): string {
  return new Intl.ListFormat(intlLocale(locale), {
    style: "long",
    type: "conjunction",
  }).format(names);
}

const NOT_DIALLABLE = /[^\d+]/g;

/** `+47 900 00 000` → `tel:+4790000000`. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(NOT_DIALLABLE, "")}`;
}

const WEB_URL = /^https?:\/\//i;

/** Web links open in a new tab; `mailto:` and `tel:` don't. */
export function isWebUrl(url: string): boolean {
  return WEB_URL.test(url);
}
