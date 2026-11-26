"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { BigEventUpdateValues } from "@/lib/big-events/form-schema";
import { updateBigEvent } from "../../../../_actions/big-events";
import { STUDIO } from "../../../../_components/studio";
import { SwitchRow } from "../../../_components/switch-row";
import { useContentAction } from "./use-content-action";

export interface ChecklistSwitches {
  membership: boolean;
  ticket: boolean;
}

const SWITCHES = [
  { column: "checklist_ticket", help: "ticketHelp", key: "ticket" },
  { column: "checklist_membership", help: "membershipHelp", key: "membership" },
] as const;

interface ChecklistSwitchesProps {
  bigEventId: string;
  checklist: ChecklistSwitches;
  /**
   * The big event's stored settings, which `updateBigEvent` takes whole;
   * null for callers who may only read.
   */
  settings: BigEventUpdateValues | null;
}

/**
 * The checklist's two automatic items (Stage 4 C7): they tick themselves
 * from each student's details. Switches for editors, a plain On/Off for
 * everyone else.
 */
export function ChecklistSwitchRows({
  bigEventId,
  checklist,
  settings,
}: ChecklistSwitchesProps) {
  const t = useTranslations("adminPortal.bigEvents.content.auto");
  const tDialog = useTranslations("adminPortal.bigEvents.content.dialog");
  const [shown, setShown] = useState(checklist);
  const { pending, run } = useContentAction();

  function change(key: keyof ChecklistSwitches, value: boolean) {
    if (!settings || pending) {
      return;
    }
    const before = shown;
    const column = SWITCHES.find((entry) => entry.key === key)?.column;
    if (!column) {
      return;
    }
    setShown({ ...shown, [key]: value });
    run(() => updateBigEvent(bigEventId, { ...settings, [column]: value }), {
      onFail: () => setShown(before),
      success: tDialog("saved"),
    });
  }

  return (
    <div className="mb-4 flex flex-col gap-2">
      <h3
        className="font-medium text-[13px] uppercase tracking-[0.06em]"
        style={{ color: STUDIO.ink3 }}
      >
        {t("title")}
      </h3>
      {SWITCHES.map((entry) =>
        settings ? (
          <SwitchRow
            checked={shown[entry.key]}
            help={t(entry.help)}
            id={`content-${entry.column}`}
            key={entry.key}
            label={t(entry.key)}
            onChange={(value) => change(entry.key, value)}
          />
        ) : (
          <div
            className="flex items-start justify-between gap-4 rounded-xl border px-4 py-3"
            key={entry.key}
            style={{ borderColor: STUDIO.rule }}
          >
            <div>
              <p className="font-medium text-sm" style={{ color: STUDIO.ink }}>
                {t(entry.key)}
              </p>
              <p
                className="mt-0.5 text-[12.5px] leading-5"
                style={{ color: STUDIO.ink3 }}
              >
                {t(entry.help)}
              </p>
            </div>
            <span className="shrink-0 text-sm" style={{ color: STUDIO.ink2 }}>
              {checklist[entry.key] ? t("on") : t("off")}
            </span>
          </div>
        )
      )}
    </div>
  );
}
