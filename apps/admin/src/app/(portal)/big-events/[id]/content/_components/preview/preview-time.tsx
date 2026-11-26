"use client";

import { osloDayAndTime } from "@repo/ui/components/big-event-screen/format";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";
import { STUDIO } from "../../../../../_components/studio";
import { LABEL_CLASS, Pill } from "../../../messages/_components/ui";
import {
  atStep,
  PRESETS,
  type PresetKey,
  type PreviewRange,
  stepAt,
} from "./moments";

interface PreviewTimeProps {
  at: number;
  /** Where each button jumps; null when there is nowhere to go. */
  moments: Record<PresetKey, number | null>;
  onChange: (at: number) => void;
  range: PreviewRange;
}

/**
 * When to look (spec D8): a slider in whole hours, and buttons for before,
 * during, going home and after.
 */
export function PreviewTime({
  at,
  moments,
  onChange,
  range,
}: PreviewTimeProps) {
  const t = useTranslations("adminPortal.bigEvents.content.preview");
  const locale = useLocale();
  const id = useId();
  // `Thu 21 Jan, 12:00` in Oslo time, as the screen writes times.
  const label = osloDayAndTime(
    new Date(at).toISOString(),
    locale === "no" ? "no" : "en"
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label className={LABEL_CLASS} htmlFor={id}>
          {t("when")}
        </label>
        <output
          className="font-medium text-sm tabular-nums"
          htmlFor={id}
          style={{ color: STUDIO.ink }}
        >
          {label}
        </output>
      </div>
      {/* Named by its visible label, "When" (WCAG 2.5.3). */}
      <input
        aria-valuetext={label}
        className="w-full accent-[#6b1e1e]"
        id={id}
        max={range.steps}
        min={0}
        onChange={(event) =>
          onChange(atStep(range, Number(event.target.value)))
        }
        step={1}
        type="range"
        value={stepAt(range, at)}
      />
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((key) => {
          const moment = moments[key];
          return (
            <Pill
              active={moment === at}
              disabled={moment === null}
              key={key}
              onClick={() => {
                if (moment !== null) {
                  onChange(moment);
                }
              }}
            >
              {t(`presets.${key}`)}
            </Pill>
          );
        })}
      </div>
      {moments.going_home === null && (
        <p className="text-xs" style={{ color: STUDIO.ink4 }}>
          {t("noGoingHome")}
        </p>
      )}
    </div>
  );
}
