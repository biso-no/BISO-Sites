import { isFeatureEnabled } from "@repo/shared/utils/feature-flags-server";
import { BigEventScreen } from "@repo/ui/components/big-event-screen/big-event-screen";
import { screenCopyFrom } from "@repo/ui/components/big-event-screen/copy";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { getLocale } from "@/app/actions/locale";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { openInAppLink } from "@/lib/big-events/app-link";
import { loadTrip, tripEventName, tripHeading } from "@/lib/big-events/trip";
import { GetTheApp } from "./get-the-app";
import { TripStates } from "./trip-states";

interface PageProps {
  params: Promise<{ slug: string }>;
}

// Per person and per moment: the session, the clock and the browser decide
// what shows, so the page renders at request time and may block, like
// `/campus/[slug]`. `connection()` comes first in both functions below:
// Cache Components rejects reading the clock (`loadMyView`'s phase) before
// the render is known to be a request.
export const instant = false;

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  await connection();
  const { slug } = await params;
  const [trip, t] = await Promise.all([
    loadTrip(slug),
    getTranslations("bigEvents.trip"),
  ]);
  return {
    title: `${tripEventName(trip) ?? t("title")} | BISO`,
    // A personal page: keep it out of every index.
    robots: { follow: false, index: false },
  };
}

/**
 * A participant's trip on the web (spec D12): read-only, for students who
 * don't have the app yet. Emails link here (C11).
 */
export default async function BigEventTripPage({ params }: PageProps) {
  await connection();
  const { slug } = await params;
  const trip = await loadTrip(slug);
  if (trip.state === "not_found") {
    notFound();
  }
  const t = await getTranslations("bigEvents.trip");

  let body: React.ReactNode;
  if (trip.state === "ok") {
    const [tScreen, locale, appScreenOn, requestHeaders] = await Promise.all([
      getTranslations("bigEvents.screen"),
      getLocale(),
      isFeatureEnabled("big_events_app_screen"),
      headers(),
    ]);
    const appLink = openInAppLink({
      enabled: appScreenOn,
      slug,
      userAgent: requestHeaders.get("user-agent"),
    });
    body = (
      <BigEventScreen
        app={appLink ? { link: appLink, stores: <GetTheApp /> } : null}
        copy={screenCopyFrom(tScreen)}
        locale={locale}
        view={trip.view}
      />
    );
  } else {
    body = <TripStates slug={slug} trip={trip} />;
  }

  return (
    <>
      <PageHeader title={tripHeading(trip, t("title"))} />
      <Section tone="paper" width="prose">
        {body}
      </Section>
    </>
  );
}
