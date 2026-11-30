import { useTranslations } from "next-intl";
import type {
  CheckinContactView,
  GrantableBus,
} from "@/lib/big-events/checkin/grants";
import { PortalButton } from "../../../../_components/portal-button";
import { STUDIO } from "../../../../_components/studio";
import { OutlineBadge, ROW_CLASS, ROW_STYLE } from "./grant-row";

interface BusContactsProps {
  /** Bus contacts with an account on their bus: access without a grant. */
  contacts: CheckinContactView[];
  /** Absent for callers who may not give access. */
  onGive?: (bus: GrantableBus) => void;
  /**
   * Buses whose contact has a name but no linked account (ruling R9). They
   * may have access by invite already; inviting again only adds (R13).
   */
  waiting: GrantableBus[];
}

/**
 * The bus contacts: the automatic ones read-only, and those not linked to
 * an account with "Give the bus contact access", which opens the add form
 * with their name and their bus.
 */
export function BusContacts({ contacts, onGive, waiting }: BusContactsProps) {
  const t = useTranslations("adminPortal.bigEvents.checkin.contacts");
  const shown = onGive ? waiting : [];
  if (contacts.length === 0 && shown.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="checkin-contacts" className="flex flex-col gap-3">
      <div>
        <h3
          className="font-medium text-[15px]"
          id="checkin-contacts"
          style={{ color: STUDIO.ink }}
        >
          {t("title")}
        </h3>
        <p className="mt-0.5 text-sm" style={{ color: STUDIO.ink3 }}>
          {t("help")}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {contacts.map((contact) => (
          <li className={ROW_CLASS} key={contact.busId} style={ROW_STYLE}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p
                  className="font-medium text-sm"
                  style={{ color: STUDIO.ink }}
                >
                  {contact.name ?? t("unnamed")}
                </p>
                <p className="text-xs" style={{ color: STUDIO.ink3 }}>
                  {contact.busName}
                </p>
              </div>
              <OutlineBadge color={STUDIO.ink3}>{t("automatic")}</OutlineBadge>
            </div>
          </li>
        ))}
        {shown.map((bus) => (
          <li className={ROW_CLASS} key={bus.id} style={ROW_STYLE}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p
                  className="font-medium text-sm"
                  style={{ color: STUDIO.ink }}
                >
                  {bus.contactName}
                </p>
                <p className="text-xs" style={{ color: STUDIO.ink3 }}>
                  {bus.name} · {t("notLinked")}
                </p>
              </div>
              <PortalButton
                aria-label={t("giveLabel", { bus: bus.name })}
                onClick={() => onGive?.(bus)}
                size="sm"
              >
                {t("give")}
              </PortalButton>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
