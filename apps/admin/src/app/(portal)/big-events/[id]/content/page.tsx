import { notFound } from "next/navigation";
import { requireNavAccess } from "@/lib/authorization";
import {
  bigEventFormInitial,
  toBigEventCampusId,
} from "@/lib/big-events/form-schema";
import { listContent } from "../../../_actions/big-event-content";
import { getBigEvent } from "../../../_actions/big-events";
import { ContentTab } from "./_components/content-tab";

interface BigEventContentPageProps {
  params: Promise<{ id: string }>;
}

/**
 * The Content tab (Stage 4): the programme, "Before you go", practical
 * info, contacts and links on the participants' screen. Everyone with
 * access to the big event reads it; only those who may change its settings
 * edit (C12).
 */
export default async function BigEventContentPage({
  params,
}: BigEventContentPageProps) {
  await requireNavAccess("portal.bigEvents");
  const { id } = await params;
  const found = await getBigEvent(id);
  if (!found) {
    notFound();
  }
  const content = await listContent(id);
  if (!content.ok) {
    notFound();
  }
  const { event } = found;
  const campusId = toBigEventCampusId(event.campus_id);

  return (
    <ContentTab
      bigEventId={event.$id}
      canEdit={content.canEdit}
      // Not set means on (C7).
      checklist={{
        membership: event.checklist_membership ?? true,
        ticket: event.checklist_ticket ?? true,
      }}
      items={content.items}
      // The switches save through `updateBigEvent`, which takes the whole
      // settings form; only editors get it.
      settings={
        content.canEdit && campusId
          ? bigEventFormInitial(event, campusId)
          : null
      }
    />
  );
}
