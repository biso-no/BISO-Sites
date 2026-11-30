import { CalendarX, TicketX } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  NeedsBiSignInState,
  StateCard,
} from "@/app/(public)/membership/join/gate-states";
import { statusPanelSecondaryAction } from "@/components/ui/status-panel";
import { tripPath } from "@/lib/big-events/app-link";
import type { TripStateView } from "@/lib/big-events/trip";

/**
 * What `/big-events/<slug>` shows when it can't show the trip (Stage 4 C9).
 * Both sign-in states start the BI sign-in and come back here.
 */
export function TripStates({
  slug,
  trip,
}: {
  slug: string;
  trip: TripStateView;
}) {
  const t = useTranslations("bigEvents.trip");

  switch (trip.state) {
    case "signed_out":
      return (
        <NeedsBiSignInState
          body={t("signedOut.body")}
          failedText={t("signInFailed")}
          returnTo={tripPath(slug)}
          title={trip.eventName}
        />
      );
    case "needs_bi":
      return (
        <NeedsBiSignInState
          body={t("needsBi.body")}
          failedText={t("signInFailed")}
          returnTo={tripPath(slug)}
        />
      );
    case "not_on_list":
      return (
        <StateCard
          body={t("notOnList.body")}
          icon={TicketX}
          title={t("notOnList.title")}
        >
          <Link className={statusPanelSecondaryAction} href="/connect/help">
            {t("notOnList.cta")}
          </Link>
        </StateCard>
      );
    default:
      return (
        <StateCard
          icon={CalendarX}
          title={trip.travel ? t("over.title") : t("over.event")}
        />
      );
  }
}
