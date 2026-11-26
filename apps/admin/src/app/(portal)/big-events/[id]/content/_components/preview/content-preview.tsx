"use client";

import type { ParticipantView } from "@repo/shared/big-events/view/types";
import type { ScreenLocale } from "@repo/ui/components/big-event-screen/format";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useState } from "react";
import type { PreviewChoices } from "@/lib/big-events/content/preview";
import { previewParticipantView } from "../../../../../_actions/big-event-content";
import { SERIF_STACK, STUDIO } from "../../../../../_components/studio";
import { LABEL_CLASS, Pill } from "../../../messages/_components/ui";
import { presetMoments, previewRange, type TripTimes } from "./moments";
import { type FrameProblem, PhoneFrame } from "./phone-frame";
import {
  type ChoiceKey,
  firstChoice,
  PreviewAsPicker,
  previewAsOf,
} from "./preview-as";
import { PreviewTime } from "./preview-time";
import { type ScreenMessages, screenCopy } from "./screen-copy";

/** The slider asks again once it has rested this long. */
const DEBOUNCE_MS = 250;
const SCREEN_LOCALES = ["no", "en"] as const satisfies ScreenLocale[];

interface ContentPreviewProps {
  bigEventId: string;
  choices: PreviewChoices;
  /** Changes with the tab's content, so the preview loads again after each save. */
  contentVersion: string;
  screenMessages: ScreenMessages;
  /** Buses show to students only with Travel on. */
  travel: boolean;
  trip: TripTimes;
}

interface Loaded {
  choice: ChoiceKey;
  view: ParticipantView;
}

/**
 * The Content tab's preview (spec D8): the participant screen in a phone
 * frame, as someone on a bus or one participant, at a chosen moment and in
 * either language. On wide screens it stays beside the editor; on narrow
 * ones it opens under "Show preview".
 */
export function ContentPreview({
  bigEventId,
  choices,
  contentVersion,
  screenMessages,
  travel,
  trip,
}: ContentPreviewProps) {
  const t = useTranslations("adminPortal.bigEvents.content.preview");
  const adminLocale = useLocale();
  const panelId = useId();
  const range = useMemo(() => previewRange(trip), [trip]);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(() => firstChoice(choices));
  const [at, setAt] = useState(
    () => presetMoments(trip, null).before ?? range.min
  );
  const [screenLocale, setScreenLocale] = useState<ScreenLocale>(
    adminLocale === "no" ? "no" : "en"
  );
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<FrameProblem | null>(null);
  const [loading, setLoading] = useState(false);

  // The bus home of the one shown, once their screen has loaded.
  const homeDepartsAt =
    loaded && loaded.choice === choice
      ? (loaded.view.buses.home?.departsAt ?? null)
      : null;
  const moments = useMemo(
    () => presetMoments(trip, homeDepartsAt),
    [trip, homeDepartsAt]
  );
  const copy = useMemo(
    () => screenCopy(screenLocale, screenMessages),
    [screenLocale, screenMessages]
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: `contentVersion` changes after every save, delete, move or switch, and the preview loads again then.
  useEffect(() => {
    if (!choice) {
      return;
    }
    let live = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const result = await previewParticipantView(
          bigEventId,
          previewAsOf(choice),
          new Date(at).toISOString(),
          screenLocale
        );
        if (!live) {
          return;
        }
        if (result.ok) {
          setLoaded({ choice, view: result.view });
          setProblem(null);
        } else {
          setProblem(result.error);
        }
      } catch {
        if (live) {
          setProblem("failed");
        }
      } finally {
        if (live) {
          setLoading(false);
        }
      }
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [bigEventId, choice, at, screenLocale, contentVersion]);

  const view = loaded?.view ?? null;
  return (
    <aside
      aria-labelledby={`${panelId}-title`}
      className="order-first xl:sticky xl:top-6 xl:order-none xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto"
    >
      <button
        aria-controls={panelId}
        aria-expanded={open}
        className="w-full rounded-lg px-4 py-2.5 font-medium text-sm xl:hidden"
        onClick={() => setOpen((value) => !value)}
        style={{ border: `0.5px solid ${STUDIO.rule2}`, color: STUDIO.ink }}
        type="button"
      >
        {open ? t("hide") : t("show")}
      </button>
      <div
        className={`${open ? "mt-5 flex" : "hidden"} flex-col gap-5 xl:mt-0 xl:flex`}
        id={panelId}
      >
        <div>
          <h2
            className="text-3xl leading-none"
            id={`${panelId}-title`}
            style={{ color: STUDIO.ink, fontFamily: SERIF_STACK }}
          >
            {t("title")}
          </h2>
          <p className="mt-2 text-sm" style={{ color: STUDIO.ink3 }}>
            {t("help")}
          </p>
        </div>
        <PreviewAsPicker
          choice={choice}
          choices={choices}
          onChange={setChoice}
        />
        <PreviewTime at={at} moments={moments} onChange={setAt} range={range} />
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className={`${LABEL_CLASS} mb-2`}>{t("language")}</legend>
          {SCREEN_LOCALES.map((locale) => (
            <Pill
              active={screenLocale === locale}
              key={locale}
              onClick={() => setScreenLocale(locale)}
            >
              {t(`languages.${locale}`)}
            </Pill>
          ))}
        </fieldset>
        <PhoneFrame
          copy={copy}
          loading={loading}
          locale={screenLocale}
          nobody={choice === null}
          problem={problem}
          view={view}
        />
        {travel && view && !view.buses.published && !problem && (
          <p className="text-xs" style={{ color: STUDIO.ink4 }}>
            {t("busesHidden")}
          </p>
        )}
      </div>
    </aside>
  );
}
