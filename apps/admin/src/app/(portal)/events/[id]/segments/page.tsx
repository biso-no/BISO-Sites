import { redirect } from "next/navigation";

interface OldSegmentsPageProps {
  params: Promise<{ id: string }>;
}

/**
 * The old event Groups ("Logistics") page, retired in big events stage 6.
 * Old bookmarks land on the event's RSVPs, which is all that stayed.
 */
export default async function OldSegmentsPage({
  params,
}: OldSegmentsPageProps) {
  const { id } = await params;
  redirect(`/events/${encodeURIComponent(id)}/rsvps`);
}
