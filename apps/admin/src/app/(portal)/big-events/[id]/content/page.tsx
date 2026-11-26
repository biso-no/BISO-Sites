import { loadMessages } from "@repo/i18n/messages";
import { notFound } from "next/navigation";
import { requireNavAccess } from "@/lib/authorization";
import { contentVersion } from "@/lib/big-events/content/preview";
import {
  listContent,
  listPreviewChoices,
} from "../../../_actions/big-event-content";
import { getBigEvent } from "../../../_actions/big-events";
import { ContentTab } from "./_components/content-tab";
import { ContentPreview } from "./_components/preview/content-preview";

interface BigEventContentPageProps {
  params: Promise<{ id: string }>;
}

/**
 * The Content tab (Stage 4): the programme, "Before you go", practical
 * info, contacts and links on the participants' screen, with a preview of
 * that screen beside it (D8). Everyone with access to the big event reads
 * and previews it; only those who may change its settings edit (C12).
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
  const [content, choices, no, en] = await Promise.all([
    listContent(id),
    listPreviewChoices(id),
    loadMessages("no"),
    loadMessages("en"),
  ]);
  if (!(content.ok && choices.ok)) {
    notFound();
  }
  const { event } = found;
  // Not set means on (C7).
  const checklist = {
    membership: event.checklist_membership ?? true,
    ticket: event.checklist_ticket ?? true,
  };

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_400px]">
      <ContentTab
        bigEventId={event.$id}
        canEdit={content.canEdit}
        checklist={checklist}
        items={content.items}
      />
      <ContentPreview
        bigEventId={event.$id}
        choices={{
          buses: choices.buses,
          capped: choices.capped,
          people: choices.people,
        }}
        contentVersion={contentVersion({ checklist, items: content.items })}
        // The screen's own words in both languages (ruling R3).
        screenMessages={{
          en: en.bigEvents.screen,
          no: no.bigEvents.screen,
        }}
        travel={event.travel_enabled === true}
        trip={{ endsAt: event.ends_at, startsAt: event.starts_at }}
      />
    </div>
  );
}
