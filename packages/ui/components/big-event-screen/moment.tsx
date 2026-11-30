import type { ProgrammeMoment } from "@repo/shared/big-events/view/programme";
import { cn } from "@repo/ui/lib/utils";
import { osloDayAndTime, osloTime } from "./format";
import { Card, meta, type ScreenContext } from "./parts";

/**
 * The programme as it happens (D8 "during" and "going home"): Now / Next and
 * today's list, from `programmeMoment`.
 */

/** What's on now and what's next (D8 "during"). */
export function NowNextCard({
  ctx,
  moment,
}: {
  ctx: ScreenContext;
  moment: ProgrammeMoment;
}) {
  const { next, now, today } = moment;
  if (!(now || next)) {
    return null;
  }
  const { copy, locale } = ctx;
  const nextIsToday = next ? today.some((item) => item.id === next.id) : false;
  return (
    <section className="rounded-biso-md border border-edge bg-surface-raised p-4 text-ink sm:p-5">
      {now ? (
        <div>
          <h3 className="type-label text-ink-muted">{copy.now}</h3>
          <p className="type-heading-card mt-1">{now.title}</p>
          <p className={meta}>
            {[now.place, now.endsAt ? copy.until(osloTime(now.endsAt)) : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      ) : null}
      {next ? (
        <div className={now ? "mt-4 border-edge border-t pt-4" : undefined}>
          <h3 className="type-label text-ink-muted">{copy.next}</h3>
          <p className="type-body mt-1 font-bold">{next.title}</p>
          <p className={meta}>
            {[
              next.place,
              nextIsToday
                ? osloTime(next.startsAt)
                : osloDayAndTime(next.startsAt, locale),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Today's programme. An item has started when it starts before the next
 * one does (`next` is the first item still to come), so no clock is needed.
 */
function itemState(
  item: ProgrammeMoment["today"][number],
  moment: ProgrammeMoment
): "now" | "past" | "later" {
  if (item.id === moment.now?.id) {
    return "now";
  }
  const started =
    !moment.next ||
    Date.parse(item.startsAt) < Date.parse(moment.next.startsAt);
  return started ? "past" : "later";
}

export function TodayCard({
  ctx,
  moment,
}: {
  ctx: ScreenContext;
  moment: ProgrammeMoment;
}) {
  if (moment.today.length === 0) {
    return null;
  }
  return (
    <Card label={ctx.copy.today}>
      <ol className="divide-y divide-edge">
        {moment.today.map((item) => {
          const state = itemState(item, moment);
          return (
            <li
              aria-current={state === "now" ? "time" : undefined}
              className={cn(
                "type-body-sm flex gap-3 py-2 first:pt-0 last:pb-0",
                state === "past" && "text-ink-muted",
                state === "now" && "font-bold"
              )}
              data-state={state}
              key={item.id}
            >
              <time
                className="type-data w-12 flex-none"
                dateTime={item.startsAt}
              >
                {osloTime(item.startsAt)}
              </time>
              <span className="min-w-0">
                {item.title}
                {item.place ? (
                  <span className="font-normal text-ink-muted">
                    {" "}
                    · {item.place}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
