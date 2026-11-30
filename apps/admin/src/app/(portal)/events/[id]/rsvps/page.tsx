import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requireNavAccess } from "@/lib/authorization";
import { listEventRsvps } from "../../../_actions/event-rsvps";
import { getEvent } from "../../../_actions/events";
import { STUDIO, StudioPageHeader } from "../../../_components/studio";
import { RsvpPanel } from "./_components/rsvp-panel";

interface EventRsvpsPageProps {
  params: Promise<{ id: string }>;
}

/** Arrangementer → an event → RSVP-er: who answered the event's RSVP. */
export default async function EventRsvpsPage({ params }: EventRsvpsPageProps) {
  await requireNavAccess("portal.events");
  const { id } = await params;

  const event = await getEvent(id);
  if (!event) {
    notFound();
  }

  const [rsvps, t, locale] = await Promise.all([
    listEventRsvps(id).catch(() => null),
    getTranslations("adminPortal.events"),
    getLocale(),
  ]);

  const title =
    event.translation_refs.find((row) => row.locale === locale)?.title ||
    event.translation_refs.find((row) => row.locale === "en")?.title ||
    event.translation_refs[0]?.title ||
    t("studio.fallback.untitled");

  return (
    <div>
      <Link
        className="mb-4 inline-flex items-center gap-1.5 text-sm"
        href={`/events/${id}`}
        style={{ color: STUDIO.ink3 }}
      >
        <ArrowLeft aria-hidden size={14} /> {t("rsvps.back")}
      </Link>
      <StudioPageHeader
        description={t("rsvps.description")}
        eyebrow={t("rsvps.title")}
        title={title}
      />
      <RsvpPanel entries={rsvps} />
    </div>
  );
}
