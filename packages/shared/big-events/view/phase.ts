import { osloDaysBetween, todayInOslo } from "../../utils/oslo-time";

export type Phase = "before" | "during" | "going_home" | "after" | "hidden";

export interface PhaseInfo {
  day: number | null;
  days: number;
  daysToGo: number | null;
  phase: Phase;
}

const MS_PER_DAY = 86_400_000;
const AFTER_DAYS = 7;

/**
 * Where a participant is in the trip (C4), in Oslo calendar days.
 * `going_home` wins over before/during/after; `hidden` comes after the
 * 7-day tail.
 */
export function eventPhase(input: {
  startsAt: string;
  endsAt: string;
  homeDepartsAt: string | null;
  now: Date;
}): PhaseInfo {
  const { now } = input;
  const start = new Date(input.startsAt);
  const end = new Date(input.endsAt);
  const startDay = todayInOslo(start);
  const today = todayInOslo(now);
  const days = osloDaysBetween(startDay, todayInOslo(end)) + 1;

  const inside = now >= start && now <= end;
  const day = inside ? osloDaysBetween(startDay, today) + 1 : null;

  const hiddenFrom = end.getTime() + AFTER_DAYS * MS_PER_DAY;
  if (now.getTime() > hiddenFrom) {
    return { day: null, days, daysToGo: null, phase: "hidden" };
  }
  if (
    input.homeDepartsAt &&
    todayInOslo(new Date(input.homeDepartsAt)) === today
  ) {
    return { day, days, daysToGo: null, phase: "going_home" };
  }
  if (now < start) {
    return {
      day: null,
      days,
      daysToGo: osloDaysBetween(today, startDay),
      phase: "before",
    };
  }
  return { day, days, daysToGo: null, phase: inside ? "during" : "after" };
}
