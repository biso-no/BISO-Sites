import { useTranslations } from "next-intl";
import type { GrantableBus } from "@/lib/big-events/checkin/grants";
import {
  PortalField,
  PortalInput,
} from "../../../../_components/portal-fields";
import { Pill } from "../../messages/_components/ui";
import type { EndFields } from "./checkin-text";

/** The add form's bus choice: "All buses" (full access only) or chosen ones. */
export function BusChoice({
  allBuses,
  buses,
  canGrantAllBuses,
  chosen,
  error,
  onAll,
  onToggle,
}: {
  allBuses: boolean;
  buses: GrantableBus[];
  canGrantAllBuses: boolean;
  chosen: string[];
  error?: string;
  onAll: () => void;
  onToggle: (busId: string) => void;
}) {
  const t = useTranslations("adminPortal.bigEvents.checkin");
  return (
    <PortalField error={error} label={t("form.buses")} required>
      <fieldset aria-label={t("form.buses")} className="flex flex-wrap gap-1.5">
        {canGrantAllBuses && (
          <Pill active={allBuses} onClick={onAll}>
            {t("helpers.allBuses")}
          </Pill>
        )}
        {buses.map((bus) => (
          <Pill
            active={!allBuses && chosen.includes(bus.id)}
            key={bus.id}
            onClick={() => onToggle(bus.id)}
          >
            {bus.name}
          </Pill>
        ))}
      </fieldset>
    </PortalField>
  );
}

/** When the access ends, as an Oslo date and time. */
export function EndField({
  end,
  error,
  onChange,
}: {
  end: EndFields;
  error?: string;
  onChange: (end: EndFields) => void;
}) {
  const t = useTranslations("adminPortal.bigEvents.checkin.form");
  return (
    <PortalField error={error} hint={t("endsHelp")} label={t("ends")} required>
      <div className="grid grid-cols-[1fr_7rem] gap-2">
        <PortalInput
          aria-label={`${t("ends")}: ${t("date")}`}
          error={Boolean(error)}
          onChange={(event) => onChange({ ...end, date: event.target.value })}
          type="date"
          value={end.date}
        />
        <PortalInput
          aria-label={`${t("ends")}: ${t("time")}`}
          error={Boolean(error)}
          onChange={(event) => onChange({ ...end, time: event.target.value })}
          type="time"
          value={end.time}
        />
      </div>
    </PortalField>
  );
}
