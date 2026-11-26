"use client";

import type { ContentKind } from "@repo/shared/big-events/tables";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type {
  ContentItem,
  MoveDirection,
} from "@/lib/big-events/content/items";
import type { ContentLang } from "@/lib/big-events/content/schema";
import type { BigEventUpdateValues } from "@/lib/big-events/form-schema";
import {
  deleteContent,
  moveContent,
} from "../../../../_actions/big-event-content";
import {
  type ChecklistSwitches,
  ChecklistSwitchRows,
} from "./checklist-switches";
import { ContentDialog } from "./content-dialog";
import { itemName } from "./content-text";
import { ContentSection, UpdatesNote } from "./content-ui";
import { DeleteContentDialog } from "./delete-dialog";
import { ItemList } from "./item-list";
import { ProgrammeList } from "./programme-list";
import { useContentAction } from "./use-content-action";

interface ContentTabProps {
  bigEventId: string;
  /** May change the content (C12); otherwise everything is read-only. */
  canEdit: boolean;
  /** Whether the checklist's two automatic items are on (C7). */
  checklist: ChecklistSwitches;
  /** Every item, programme by start and the rest in their set order. */
  items: ContentItem[];
  /** The stored settings for the switches; null without edit rights. */
  settings: BigEventUpdateValues | null;
}

/** Which dialog is open; `key` remounts it so its form starts fresh. */
type DialogState = {
  item: ContentItem | null;
  key: number;
  kind: ContentKind;
} | null;

const LISTED = ["info", "contact", "link"] as const;

/**
 * The Content tab (Stage 4): what participants see on their screen, one
 * section per kind, then a note that updates are sent from Messages.
 */
export function ContentTab({
  bigEventId,
  canEdit,
  checklist,
  items,
  settings,
}: ContentTabProps) {
  const t = useTranslations("adminPortal.bigEvents.content");
  const lang: ContentLang = useLocale() === "no" ? "no" : "en";
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<ContentItem | null>(null);
  const { pending, run } = useContentAction();

  const byKind = useMemo(() => {
    const map = new Map<ContentKind, ContentItem[]>();
    for (const item of items) {
      map.set(item.kind, [...(map.get(item.kind) ?? []), item]);
    }
    return (kind: ContentKind) => map.get(kind) ?? [];
  }, [items]);

  const open = (kind: ContentKind, item: ContentItem | null = null) =>
    setDialog((prev) => ({ item, key: (prev?.key ?? 0) + 1, kind }));
  const addTo = (kind: ContentKind) => (canEdit ? () => open(kind) : undefined);
  const actions = canEdit
    ? {
        onDelete: setDeleting,
        onEdit: (item: ContentItem) => open(item.kind, item),
        onMove: (item: ContentItem, direction: MoveDirection) =>
          run(() => moveContent(item.id, direction)),
        pending,
      }
    : undefined;

  function confirmDelete() {
    const target = deleting;
    if (!target) {
      return;
    }
    run(() => deleteContent(target.id), {
      onFail: () => setDeleting(null),
      onSuccess: () => setDeleting(null),
      success: t("deleteDialog.deleted"),
    });
  }

  return (
    <div className="flex flex-col gap-10">
      <ContentSection kind="programme" onAdd={addTo("programme")}>
        <ProgrammeList
          actions={actions}
          items={byKind("programme")}
          lang={lang}
        />
      </ContentSection>
      <ContentSection kind="checklist" onAdd={addTo("checklist")}>
        <ChecklistSwitchRows
          bigEventId={bigEventId}
          checklist={checklist}
          // Starts again from the stored values after each refresh.
          key={`${checklist.ticket}-${checklist.membership}`}
          settings={canEdit ? settings : null}
        />
        <ItemList
          actions={actions}
          items={byKind("checklist")}
          kind="checklist"
          lang={lang}
        />
      </ContentSection>
      {LISTED.map((kind) => (
        <ContentSection key={kind} kind={kind} onAdd={addTo(kind)}>
          <ItemList
            actions={actions}
            items={byKind(kind)}
            kind={kind}
            lang={lang}
          />
        </ContentSection>
      ))}
      <UpdatesNote bigEventId={bigEventId} />

      {dialog && (
        <ContentDialog
          bigEventId={bigEventId}
          item={dialog.item}
          key={dialog.key}
          kind={dialog.kind}
          lang={lang}
          onClose={() => setDialog(null)}
        />
      )}
      <DeleteContentDialog
        name={deleting ? itemName(deleting, lang) || t("untitled") : null}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
        pending={pending}
      />
    </div>
  );
}
