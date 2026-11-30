"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { setChecklistSwitch } from "../../../../_actions/big-event-content";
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
  /** Switches for editors; a plain On/Off for those who may only read. */
  canEdit: boolean;
  checklist: ChecklistSwitches;
}

/**
 * The checklist's two automatic items (Stage 4 C7): they tick themselves
 * from each student's details. Switches for editors, a plain On/Off for
 * everyone else.
 */
export function ChecklistSwitchRows({
  bigEventId,
  canEdit,
  checklist,
}: ChecklistSwitchesProps) {
  const t = useTranslations("adminPortal.bigEvents.content.auto");
  const tDialog = useTranslations("adminPortal.bigEvents.content.dialog");
  const [shown, setShown] = useState(checklist);
  const { pending, run } = useContentAction();

  function change(entry: (typeof SWITCHES)[number], value: boolean) {
    if (!canEdit || pending) {
      return;
    }
    const before = shown;
    setShown({ ...shown, [entry.key]: value });
    // Only this one column is written (ruling R18).
    run(() => setChecklistSwitch(bigEventId, entry.column, value), {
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
        canEdit ? (
          <SwitchRow
            checked={shown[entry.key]}
            help={t(entry.help)}
            id={`content-${entry.column}`}
            key={entry.key}
            label={t(entry.key)}
            onChange={(value) => change(entry, value)}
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
