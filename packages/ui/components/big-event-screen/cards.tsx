import type {
  BusView,
  ParticipantView,
} from "@repo/shared/big-events/view/types";
import { cn } from "@repo/ui/lib/utils";
import { Check } from "lucide-react";
import { nameList, osloDateRange, osloDayAndTime, telHref } from "./format";
import {
  Card,
  meta,
  OutLink,
  pillLink,
  type ScreenContext,
  textLink,
  type Update,
  UpdateItem,
} from "./parts";

type Checklist = ParticipantView["checklist"];

/** What the hero says above the event name, per phase. */
function heroEyebrow(view: ParticipantView, ctx: ScreenContext): string {
  const { phase } = view;
  const dates = osloDateRange(
    view.event.startsAt,
    view.event.endsAt,
    ctx.locale
  );
  const day = phase.day ? ctx.copy.dayOf(phase.day, phase.days) : null;
  switch (phase.phase) {
    case "during":
      return day ?? dates;
    case "going_home":
      return [day, ctx.copy.goingHome].filter(Boolean).join(" · ");
    default:
      return dates;
  }
}

/** The line that matters most right now, under the event name. */
function heroLine(view: ParticipantView, ctx: ScreenContext): string | null {
  const { phase } = view;
  switch (phase.phase) {
    case "before":
      return phase.daysToGo === null ? null : ctx.copy.daysToGo(phase.daysToGo);
    case "after":
      return ctx.copy.after;
    case "hidden":
      return view.event.travel ? ctx.copy.over : ctx.copy.overEvent;
    default:
      return null;
  }
}

export function Hero({
  ctx,
  view,
}: {
  ctx: ScreenContext;
  view: ParticipantView;
}) {
  const { event } = view;
  const place = [event.placeName, event.placeAddress]
    .filter(Boolean)
    .join(", ");
  const line = heroLine(view, ctx);
  return (
    <div className="overflow-hidden rounded-biso-md border border-edge bg-surface-sunken text-ink">
      {event.heroImageUrl ? (
        // A plain <img>: this screen renders in apps/web and apps/admin, and
        // the hero is the organizer's own upload. The event name beside it
        // says what it shows.
        <img
          alt=""
          className="aspect-[16/9] w-full object-cover"
          height={720}
          src={event.heroImageUrl}
          width={1280}
        />
      ) : null}
      <div className="p-4 sm:p-5">
        <p className="type-label text-ink-muted">{heroEyebrow(view, ctx)}</p>
        <h2 className="type-display-sm mt-1 break-words">{event.name}</h2>
        {place ? <p className={cn(meta, "mt-1")}>{place}</p> : null}
        {line ? (
          <p className="type-heading-card mt-3 text-ink-accent">{line}</p>
        ) : null}
      </div>
    </div>
  );
}

/** My bus on one leg, with the bus contact to call (C5). */
export function BusCard({
  bus,
  ctx,
  emphasis = false,
  label,
}: {
  bus: BusView;
  ctx: ScreenContext;
  emphasis?: boolean;
  label: string;
}) {
  const { copy, locale } = ctx;
  return (
    <Card
      className={emphasis ? "border-2 border-ink" : undefined}
      label={label}
    >
      <p className="type-heading-card">{bus.name}</p>
      {bus.departsAt ? (
        <p className="type-body-sm mt-1 font-semibold">
          {copy.departs(osloDayAndTime(bus.departsAt, locale))}
        </p>
      ) : null}
      {bus.meetingPoint ? (
        <p className={meta}>{copy.meetingPoint(bus.meetingPoint)}</p>
      ) : null}
      {bus.arrivalNote ? <p className={meta}>{bus.arrivalNote}</p> : null}
      {bus.contactName || bus.contactPhone ? (
        <p className={cn(meta, "mt-2")}>
          {bus.contactName ? copy.busContact(bus.contactName) : null}
          {bus.contactName && bus.contactPhone ? " · " : null}
          {bus.contactPhone ? (
            <a className={textLink} href={telHref(bus.contactPhone)}>
              {bus.contactPhone}
            </a>
          ) : null}
        </p>
      ) : null}
      {bus.mapsUrl ? (
        <div className="mt-3">
          <OutLink className={pillLink} href={bus.mapsUrl} newTab={copy.newTab}>
            {copy.map}
          </OutLink>
        </div>
      ) : null}
    </Card>
  );
}

/**
 * "Your room", with the number once it is set. Never the room's own name:
 * imported rooms are named after the person who bought them (ruling R24).
 * Roommates show by name (C5).
 */
export function RoomCard({
  ctx,
  room,
}: {
  ctx: ScreenContext;
  room: NonNullable<ParticipantView["room"]>;
}) {
  const { copy, locale } = ctx;
  return (
    <Card label={copy.room}>
      {room.number ? (
        <p className="type-heading-card">{copy.roomNumber(room.number)}</p>
      ) : null}
      {room.roommates.length > 0 ? (
        <p className={meta}>
          {copy.roommates(nameList(room.roommates, locale))}
        </p>
      ) : null}
      {room.number ? null : <p className={meta}>{copy.roomNumberLater}</p>}
    </Card>
  );
}

/** Buddy group with its members' names; a team or other group by name (C5). */
export function GroupsCard({
  ctx,
  groups,
}: {
  ctx: ScreenContext;
  groups: ParticipantView["groups"];
}) {
  if (groups.length === 0) {
    return null;
  }
  const { copy, locale } = ctx;
  return (
    <Card label={copy.groups}>
      <ul className="space-y-2">
        {groups.map((group, index) => (
          <li key={`${group.kind}:${group.name}:${index}`}>
            <p className="type-body font-bold">{group.name}</p>
            <p className={meta}>
              {[
                copy.groupKind[group.kind],
                group.members.length > 0
                  ? nameList(group.members, locale)
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** One update as its own card: Important in red, the others marked yellow. */
export function UpdateCard({
  ctx,
  label,
  update,
}: {
  ctx: ScreenContext;
  label: string;
  update: Update;
}) {
  return (
    <Card
      className={
        update.important
          ? "border-danger/40 bg-danger/5"
          : "border-l-4 border-l-marker"
      }
      label={label}
      labelClassName={update.important ? "text-danger" : undefined}
    >
      <UpdateItem ctx={ctx} update={update} />
    </Card>
  );
}

function checklistState(
  done: boolean | null,
  ctx: ScreenContext
): string | null {
  if (done === null) {
    return null;
  }
  return done ? ctx.copy.checklistDone : ctx.copy.checklistNotDone;
}

/**
 * Read-only on the web (D12): the automatic items show whether they're
 * done, the organizers' items are a plain list.
 */
export function ChecklistCard({
  ctx,
  items,
}: {
  ctx: ScreenContext;
  items: Checklist;
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <Card label={ctx.copy.checklist}>
      <ul className="space-y-1.5">
        {items.map((item) => {
          const state = checklistState(item.done, ctx);
          return (
            <li className="type-body-sm flex items-start gap-2" key={item.id}>
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 flex size-4 flex-none items-center justify-center rounded-biso-sm border",
                  item.done === true
                    ? "border-success bg-success text-paper"
                    : "border-ink-muted"
                )}
              >
                {item.done === true ? <Check className="size-3" /> : null}
              </span>
              <span>
                {item.text}
                {state ? <span className="sr-only"> ({state})</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
