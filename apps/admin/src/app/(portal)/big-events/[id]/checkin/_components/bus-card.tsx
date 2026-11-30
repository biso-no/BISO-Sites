import type { BoardLeg } from "@repo/shared/big-events/checkin/board";
import type { GroupLeg } from "@repo/shared/big-events/tables";
import { formatOsloTime } from "@repo/shared/utils/oslo-time";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";
import type { CheckinBoardBus } from "@/lib/big-events/checkin/results";
import { PortalButton } from "../../../../_components/portal-button";
import {
  SERIF_STACK,
  STUDIO,
  studioSurface,
} from "../../../../_components/studio";
import { LABEL_CLASS } from "../../messages/_components/ui";
import { osloWhen } from "./checkin-text";
import { OutlineBadge } from "./grant-row";

const SPACES = /\s+/g;

/** Who a tick is for. */
export interface TickTarget {
  name: string;
  participantId: string;
}

export type OnTick = (busId: string, person: TickTarget, undo: boolean) => void;

interface PeopleProps {
  board: BoardLeg;
  /** Shows the tick and undo buttons (the caller manages the bus). */
  canTick: boolean;
  isBusy: (participantId: string) => boolean;
  onTick: (person: TickTarget, undo: boolean) => void;
}

/**
 * The people not on board yet, with their ticket phone and "Check in". On
 * the way home those who rode out come first, tagged (plan K5).
 */
function MissingPeople({ board, canTick, isBusy, onTick }: PeopleProps) {
  const t = useTranslations("adminPortal.bigEvents.checkin.board");
  if (board.total === 0) {
    return (
      <p className="text-sm" style={{ color: STUDIO.ink4 }}>
        {t("nobody")}
      </p>
    );
  }
  if (board.missing.length === 0) {
    return (
      <p className="font-medium text-sm" style={{ color: STUDIO.leaf }}>
        {t("everyone")}
      </p>
    );
  }
  return (
    <section>
      <h4 className={LABEL_CLASS}>
        {t("missing", { count: board.missing.length })}
      </h4>
      <ul className="mt-1">
        {board.missing.map((person) => (
          <li
            className="flex items-center justify-between gap-3 border-b py-2 last:border-b-0"
            key={person.participantId}
            style={{ borderColor: STUDIO.rule }}
          >
            <div className="min-w-0">
              <p
                className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium text-sm"
                style={{ color: STUDIO.ink }}
              >
                {person.name}
                {person.rodeOut && (
                  <OutlineBadge color={STUDIO.sky}>{t("rodeOut")}</OutlineBadge>
                )}
              </p>
              {person.phone ? (
                <a
                  className="text-xs underline-offset-2 hover:underline"
                  href={`tel:${person.phone.replace(SPACES, "")}`}
                  style={{ color: STUDIO.sky }}
                >
                  {person.phone}
                </a>
              ) : (
                <p className="text-xs" style={{ color: STUDIO.ink4 }}>
                  {t("noPhone")}
                </p>
              )}
            </div>
            {canTick && (
              <PortalButton
                aria-label={t("checkInLabel", { name: person.name })}
                className="shrink-0"
                loading={isBusy(person.participantId)}
                onClick={() => onTick(person, false)}
                size="sm"
                variant="primary"
              >
                {t("checkIn")}
              </PortalButton>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "On board (47)", folded away, each with when, how and "Undo". */
function OnBoardPeople({ board, canTick, isBusy, onTick }: PeopleProps) {
  const t = useTranslations("adminPortal.bigEvents.checkin.board");
  return (
    <details>
      <summary
        className="cursor-pointer font-medium text-sm"
        style={{ color: STUDIO.ink2 }}
      >
        {t("onBoard", { count: board.onBoardPeople.length })}
      </summary>
      <ul className="mt-1">
        {board.onBoardPeople.map((person) => (
          <li
            className="flex items-center justify-between gap-3 border-b py-1.5 last:border-b-0"
            key={person.participantId}
            style={{ borderColor: STUDIO.rule }}
          >
            <div className="min-w-0">
              <p className="text-sm" style={{ color: STUDIO.ink }}>
                {person.name}
              </p>
              <p className="text-xs" style={{ color: STUDIO.ink3 }}>
                {[
                  formatOsloTime(person.at),
                  person.method ? t(`method.${person.method}`) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            {canTick && (
              <PortalButton
                aria-label={t("undoLabel", { name: person.name })}
                className="shrink-0"
                loading={isBusy(person.participantId)}
                onClick={() => onTick(person, true)}
                size="sm"
                variant="ghost"
              >
                {t("undo")}
              </PortalButton>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The busy key of a tick: one person on one bus and leg. */
export function tickKey(
  busId: string,
  leg: GroupLeg,
  participantId: string
): string {
  return `${busId}:${leg}:${participantId}`;
}

interface BusCardProps {
  bus: CheckinBoardBus;
  /** `tickKey`s of the ticks being saved. */
  busy: ReadonlySet<string>;
  leg: GroupLeg;
  onTick: OnTick;
}

/** One bus on one leg: a big "47/50", who is missing and who is on board. */
export function BusCard({ bus, busy, leg, onTick }: BusCardProps) {
  const t = useTranslations("adminPortal.bigEvents.checkin.board");
  const locale = useLocale();
  const headingId = useId();
  const board = bus.legs[leg];
  const departs = bus.departsAt[leg];
  const complete = board.total > 0 && board.missing.length === 0;
  const people: PeopleProps = {
    board,
    canTick: bus.canTick,
    isBusy: (participantId) => busy.has(tickKey(bus.id, leg, participantId)),
    onTick: (person, undo) => onTick(bus.id, person, undo),
  };

  return (
    <article
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-2xl p-5"
      style={studioSurface}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3
            className="break-words font-medium text-[15px]"
            id={headingId}
            style={{ color: STUDIO.ink }}
          >
            {bus.name}
          </h3>
          {departs && (
            <p className="mt-0.5 text-xs" style={{ color: STUDIO.ink3 }}>
              {t("leaves", { time: osloWhen(departs, locale) })}
            </p>
          )}
        </div>
        <p
          className="shrink-0 text-4xl tabular-nums leading-none"
          style={{
            color: complete ? STUDIO.leaf : STUDIO.ink,
            fontFamily: SERIF_STACK,
          }}
        >
          <span aria-hidden>
            {board.onBoard}/{board.total}
          </span>
          <span className="sr-only">
            {t("onBoardOf", { onBoard: board.onBoard, total: board.total })}
          </span>
        </p>
      </header>
      <MissingPeople {...people} />
      {board.onBoardPeople.length > 0 && <OnBoardPeople {...people} />}
    </article>
  );
}
