import { todayInOslo } from "../../utils/oslo-time";

export interface ProgrammeItemView {
  endsAt: string | null;
  id: string;
  note: string | null;
  place: string | null;
  startsAt: string;
  title: string;
}

export interface ProgrammeMoment {
  next: ProgrammeItemView | null;
  now: ProgrammeItemView | null;
  today: ProgrammeItemView[];
}

const time = (value: string) => new Date(value).getTime();

/**
 * What is on now and next. An item without `endsAt` runs until the next item
 * starts, or until the end of its Oslo day.
 */
export function programmeMoment(
  items: ProgrammeItemView[],
  now: Date
): ProgrammeMoment {
  const sorted = [...items].sort(
    (a, b) => time(a.startsAt) - time(b.startsAt) || a.id.localeCompare(b.id)
  );
  const nowMs = now.getTime();
  const today = todayInOslo(now);

  let current: ProgrammeItemView | null = null;
  let next: ProgrammeItemView | null = null;
  for (const [index, item] of sorted.entries()) {
    const start = time(item.startsAt);
    if (start > nowMs) {
      next ??= item;
      continue;
    }
    if (item.endsAt) {
      if (time(item.endsAt) > nowMs) {
        current = item;
      }
      continue;
    }
    const following = sorted
      .slice(index + 1)
      .find((o) => time(o.startsAt) > start);
    const followingStarted = following && time(following.startsAt) <= nowMs;
    if (!followingStarted && todayInOslo(new Date(item.startsAt)) === today) {
      current = item;
    }
  }

  return {
    next,
    now: current,
    today: sorted.filter((i) => todayInOslo(new Date(i.startsAt)) === today),
  };
}
