"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type {
  PreviewAs,
  PreviewChoices,
} from "@/lib/big-events/content/preview";
import { STUDIO } from "../../../../../_components/studio";
import { matchesName } from "../../../messages/_components/people-picker";
import {
  FIELD_CLASS,
  LABEL_CLASS,
  Pill,
} from "../../../messages/_components/ui";

/** Most matches shown at once; typing more narrows them. */
const MATCHES_SHOWN = 8;

/** One string per choice, so it can be state and an effect dependency. */
export type ChoiceKey = `bus:${string}` | `person:${string}`;

export const busKey = (id: string): ChoiceKey => `bus:${id}`;
export const personKey = (id: string): ChoiceKey => `person:${id}`;

export function previewAsOf(key: ChoiceKey): PreviewAs {
  const [kind, ...rest] = key.split(":");
  const id = rest.join(":");
  return kind === "bus" ? { busId: id } : { participantId: id };
}

/** The first bus when there are buses, else the first person. */
export function firstChoice(choices: PreviewChoices): ChoiceKey | null {
  const [bus] = choices.buses;
  if (bus) {
    return busKey(bus.id);
  }
  const [person] = choices.people;
  return person ? personKey(person.id) : null;
}

interface PreviewAsPickerProps {
  choice: ChoiceKey | null;
  choices: PreviewChoices;
  onChange: (choice: ChoiceKey) => void;
}

/**
 * "Preview as" (spec D8): "Someone on <bus>" for each bus the caller may
 * see, and a name search over the people they may see.
 */
export function PreviewAsPicker({
  choice,
  choices,
  onChange,
}: PreviewAsPickerProps) {
  const t = useTranslations("adminPortal.bigEvents.content.preview");
  const tCampus = useTranslations("adminPortal.bigEvents.campuses");
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const matches = searching
    ? choices.people
        .filter((person) => matchesName(person.name, query))
        .slice(0, MATCHES_SHOWN)
    : [];

  // On a big event with buses from several campuses, "Bus 1" needs its campus.
  const severalCampuses =
    new Set(choices.buses.map((each) => each.campusId)).size > 1;
  const busLabel = ({ campusId, name }: PreviewChoices["buses"][number]) =>
    severalCampuses && campusId
      ? t("someoneOnFrom", { bus: name, campus: tCampus(campusId) })
      : t("someoneOn", { bus: name });

  const bus = choices.buses.find((each) => busKey(each.id) === choice);
  const person = choices.people.find((each) => personKey(each.id) === choice);
  const showing = bus ? busLabel(bus) : (person?.name ?? null);

  function pick(next: ChoiceKey) {
    setQuery("");
    onChange(next);
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className={`${LABEL_CLASS} mb-2`}>{t("as")}</legend>
      {choices.buses.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {choices.buses.map((each) => (
            <Pill
              active={busKey(each.id) === choice}
              key={each.id}
              onClick={() => pick(busKey(each.id))}
            >
              {busLabel(each)}
            </Pill>
          ))}
        </div>
      )}
      {choices.people.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <input
            aria-label={t("find")}
            autoComplete="off"
            className={FIELD_CLASS}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("find")}
            type="search"
            value={query}
          />
          {searching && matches.length === 0 && (
            <p className="text-sm" style={{ color: STUDIO.ink3 }}>
              {t("noMatch")}
            </p>
          )}
          {matches.length > 0 && (
            <ul className="flex flex-col gap-1">
              {matches.map((each) => (
                <li key={each.id}>
                  <button
                    className="w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-white"
                    onClick={() => pick(personKey(each.id))}
                    style={{
                      border: `0.5px solid ${STUDIO.rule}`,
                      color: STUDIO.ink,
                    }}
                    type="button"
                  >
                    {each.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {choices.capped && (
            <p className="text-xs" style={{ color: STUDIO.ink4 }}>
              {t("capped", { max: choices.people.length })}
            </p>
          )}
        </div>
      )}
      {showing && (
        <p
          aria-live="polite"
          className="font-medium text-sm"
          style={{ color: STUDIO.ink2 }}
        >
          {t("showing", { name: showing })}
        </p>
      )}
    </fieldset>
  );
}
