"use client";

import { GROUP_LEGS, type GroupLeg } from "@repo/shared/big-events/tables";
import { formatOsloTime } from "@repo/shared/utils/oslo-time";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import type { CheckinBoardBus } from "@/lib/big-events/checkin/results";
import {
  getCheckinBoard,
  tickFromAdmin,
} from "../../../../_actions/big-event-checkin";
import { SERIF_STACK, STUDIO } from "../../../../_components/studio";
import { Pill } from "../../messages/_components/ui";
import { BusCard, type TickTarget, tickKey } from "./bus-card";
import { refusalKey } from "./checkin-text";
import { useRefreshWhileVisible } from "./use-refresh-while-visible";

/** How often the board is loaded again while the tab is visible (K7). */
const REFRESH_MS = 15_000;

interface LiveBoardProps {
  bigEventId: string;
  /** Every bus the caller sees, as the page loaded it. */
  buses: CheckinBoardBus[];
  /** Home from the day of the home departure, Out before it. */
  initialLeg: GroupLeg;
  /** When the page loaded the board. */
  loadedAt: string;
}

/**
 * The live board (plan K7): every bus on the chosen leg with "47/50", who
 * is missing and who is on board. It loads again every 15 seconds while
 * the tab is visible and right after each tick or undo.
 */
export function LiveBoard({
  bigEventId,
  buses: initial,
  initialLeg,
  loadedAt,
}: LiveBoardProps) {
  const t = useTranslations("adminPortal.bigEvents.checkin");
  const [buses, setBuses] = useState(initial);
  const [leg, setLeg] = useState<GroupLeg>(initialLeg);
  const [updatedAt, setUpdatedAt] = useState(loadedAt);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const inFlight = useRef(new Set<string>());
  const loads = useRef(0);

  const load = useCallback(async () => {
    const request = ++loads.current;
    try {
      const result = await getCheckinBoard(bigEventId);
      // A later load has the newer board.
      if (request !== loads.current) {
        return;
      }
      if (result.ok) {
        setBuses(result.buses);
        setUpdatedAt(new Date().toISOString());
      }
      setStale(!result.ok);
    } catch {
      if (request === loads.current) {
        setStale(true);
      }
    }
  }, [bigEventId]);

  useRefreshWhileVisible(load, REFRESH_MS);

  const setBusyKeys = () => setBusy(new Set(inFlight.current));

  async function tick(busId: string, person: TickTarget, undo: boolean) {
    // The leg is part of the key: an Out and a Home tick are apart (R15).
    const key = tickKey(busId, leg, person.participantId);
    // A second click while the first is saving does nothing.
    if (inFlight.current.has(key)) {
      return;
    }
    inFlight.current.add(key);
    setBusyKeys();
    try {
      const result = await tickFromAdmin(bigEventId, {
        busId,
        leg,
        participantId: person.participantId,
        undo,
      });
      if (result.ok) {
        toast.success(
          t(undo ? "board.undone" : "board.checkedIn", { name: person.name })
        );
      } else {
        toast.error(t(`refusals.${refusalKey("tick", result.error)}`));
      }
    } catch {
      toast.error(t("refusals.failed"));
    }
    await load();
    inFlight.current.delete(key);
    setBusyKeys();
  }

  return (
    <section aria-labelledby="checkin-board" className="flex flex-col gap-4">
      <div
        className="flex flex-wrap items-end justify-between gap-3 border-b pb-3"
        style={{ borderColor: STUDIO.rule }}
      >
        <div className="min-w-0">
          <h2
            className="text-3xl leading-none"
            id="checkin-board"
            style={{ color: STUDIO.ink, fontFamily: SERIF_STACK }}
          >
            {t("board.title")}
          </h2>
          <p className="mt-2 text-sm" style={{ color: STUDIO.ink3 }}>
            {t("board.help")}
          </p>
        </div>
        <fieldset className="flex gap-1.5">
          <legend className="sr-only">{t("board.legLabel")}</legend>
          {GROUP_LEGS.map((value) => (
            <Pill
              active={leg === value}
              key={value}
              onClick={() => setLeg(value)}
            >
              {t(`board.legs.${value}`)}
            </Pill>
          ))}
        </fieldset>
      </div>
      <p
        className="text-xs"
        style={{ color: stale ? STUDIO.claret : STUDIO.ink4 }}
      >
        {stale
          ? t("board.stale")
          : t("board.updated", { time: formatOsloTime(updatedAt) ?? "" })}
      </p>
      {buses.length === 0 ? (
        <p className="text-sm" style={{ color: STUDIO.ink3 }}>
          {t("board.noBuses")}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {buses.map((bus) => (
            <BusCard
              bus={bus}
              busy={busy}
              key={bus.id}
              leg={leg}
              onTick={tick}
            />
          ))}
        </div>
      )}
    </section>
  );
}
