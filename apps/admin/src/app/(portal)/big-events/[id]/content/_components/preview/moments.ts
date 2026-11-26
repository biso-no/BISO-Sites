import {
  osloDaysBetween,
  osloWallClockToIso,
  todayInOslo,
} from "@repo/shared/utils/oslo-time";

/**
 * The preview's clock (spec D8): a slider in whole hours from 14 days before
 * the start to 7 days after the end, and four moments to jump to. Times are
 * milliseconds; days and noon are Oslo's. Client-safe.
 */

export const PRESETS = ["before", "during", "going_home", "after"] as const;
export type PresetKey = (typeof PRESETS)[number];

export interface TripTimes {
  endsAt: string;
  startsAt: string;
}

export interface PreviewRange {
  max: number;
  min: number;
  /** Hours from `min` to `max`: the slider's last step. */
  steps: number;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const RANGE_DAYS_BEFORE = 14;
const RANGE_DAYS_AFTER = 7;
const BEFORE_DAYS = 3;
const ONE_DAY_EVENT_HOURS = 2;
const HOME_LEAD_HOURS = 2;

/** `YYYY-MM-DD` moved by whole days. */
function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);
}

/** The Oslo wall-clock time on an Oslo day, as an instant. */
function osloAt(day: string, time: string): number {
  return Date.parse(osloWallClockToIso(`${day}T${time}`) ?? "");
}

const osloDay = (at: number) => todayInOslo(new Date(at));

export function previewRange(trip: TripTimes): PreviewRange {
  const from = Date.parse(trip.startsAt) - RANGE_DAYS_BEFORE * DAY;
  const min = Math.floor(from / HOUR) * HOUR;
  const max = Date.parse(trip.endsAt) + RANGE_DAYS_AFTER * DAY;
  return { max, min, steps: Math.ceil((max - min) / HOUR) };
}

/** The slider step nearest to `at`, inside the range. */
export function stepAt(range: PreviewRange, at: number): number {
  const step = Math.round((at - range.min) / HOUR);
  return Math.min(Math.max(step, 0), range.steps);
}

export function atStep(range: PreviewRange, step: number): number {
  return range.min + step * HOUR;
}

/** The second Oslo day at 12:00, or two hours in for a one-day event; always inside the trip. */
function duringMoment(trip: TripTimes): number {
  const start = Date.parse(trip.startsAt);
  const end = Date.parse(trip.endsAt);
  const startDay = osloDay(start);
  const days = osloDaysBetween(startDay, osloDay(end)) + 1;
  const moment =
    days > 1
      ? osloAt(addDays(startDay, 1), "12:00")
      : start + ONE_DAY_EVENT_HOURS * HOUR;
  return moment >= start && moment <= end
    ? moment
    : start + Math.floor((end - start) / 2);
}

/** Two hours before the bus home leaves, but never before that Oslo day. */
function goingHomeMoment(homeDepartsAt: string): number {
  const departs = Date.parse(homeDepartsAt);
  const moment = departs - HOME_LEAD_HOURS * HOUR;
  const day = osloDay(departs);
  return osloDay(moment) === day ? moment : osloAt(day, "00:00");
}

/**
 * Where each button jumps: 3 days before the start at 12:00, the second
 * day at 12:00, two hours before the bus home (none without one) and the
 * day after the end.
 */
export function presetMoments(
  trip: TripTimes,
  homeDepartsAt: string | null
): Record<PresetKey, number | null> {
  const startDay = osloDay(Date.parse(trip.startsAt));
  return {
    after: Date.parse(trip.endsAt) + DAY,
    before: osloAt(addDays(startDay, -BEFORE_DAYS), "12:00"),
    during: duringMoment(trip),
    going_home: homeDepartsAt ? goingHomeMoment(homeDepartsAt) : null,
  };
}
