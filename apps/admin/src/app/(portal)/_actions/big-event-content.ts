"use server";

import { ID } from "@repo/api";
import { createAdminClient } from "@repo/api/server";
import { BIG_EVENT_TABLES } from "@repo/shared/big-events/tables";
import { loadParticipantView } from "@repo/shared/big-events/view/load";
import type { ParticipantView } from "@repo/shared/big-events/view/types";
import { requireAuth } from "@/lib/authorization";
import {
  canEditBigEventSettings,
  nameCampusFilter,
} from "@/lib/big-events/access";
import { revalidateBigEvent } from "@/lib/big-events/action-helpers";
import {
  type ContentItem,
  type MoveDirection,
  moveSorts,
  nextSort,
  sortContentRows,
  toContentItem,
} from "@/lib/big-events/content/items";
import {
  loadPreviewChoices,
  type PreviewAs,
  type PreviewChoices,
  previewRequestSchema,
  resolvePreviewAs,
} from "@/lib/big-events/content/preview";
import {
  type ChecklistSwitch,
  type ContentSaveInput,
  checklistSwitchSchema,
  contentIdSchema,
  contentSaveSchema,
} from "@/lib/big-events/content/schema";
import {
  fillContentLanguage,
  listEventContent,
  readContent,
} from "@/lib/big-events/content/store";
import { planContentSave } from "@/lib/big-events/content/texts";
import {
  scheduleContentTranslation,
  translateContentFields,
} from "@/lib/content-translation.server";
import { logAuditEvent } from "./audit-log";
import { getBigEvent } from "./big-events";

/**
 * The Content tab (Stage 4 C1–C3, C12): programme, checklist, info pages,
 * contacts and links shown on the participant screen. Anyone with access to
 * the big event reads them; only those who may change its settings edit.
 * Expected refusals come back as `{ ok: false, error }`; anything else
 * throws.
 */

const DATABASE_ID = "app";
const CONTENT = BIG_EVENT_TABLES.content;
const RESOURCE_TYPE = "big_event_content";

interface Refusal<E extends string> {
  error: E;
  ok: false;
}

function refuse<E extends string>(error: E): Refusal<E> {
  return { error, ok: false };
}

/** The big event when the caller may edit its content (C12), else null. */
async function editableBigEvent(bigEventId: string) {
  const found = await getBigEvent(bigEventId);
  return found && canEditBigEventSettings(found.access) ? found : null;
}

export async function listContent(
  bigEventId: string
): Promise<
  { canEdit: boolean; items: ContentItem[]; ok: true } | Refusal<"no_access">
> {
  const found = await getBigEvent(bigEventId);
  if (!found) {
    return refuse("no_access");
  }
  const { db } = await createAdminClient();
  const rows = await listEventContent(db, bigEventId);
  return {
    canEdit: canEditBigEventSettings(found.access),
    items: sortContentRows(rows).map(toContentItem),
    ok: true,
  };
}

/**
 * Creates or updates one item. Info HTML is sanitized (C3). The other
 * language is filled in the background when it is empty or machine-filled,
 * and a hand edit of a machine-filled language keeps it from being
 * overwritten again (C2; see `planContentSave`).
 */
export async function saveContent(
  bigEventId: string,
  input: ContentSaveInput
): Promise<
  { id: string; ok: true } | Refusal<"invalid" | "no_access" | "not_found">
> {
  const ctx = await requireAuth();
  if (!(await editableBigEvent(bigEventId))) {
    return refuse("no_access");
  }
  const parsed = contentSaveSchema.safeParse(input);
  if (!parsed.success) {
    return refuse("invalid");
  }
  const data = parsed.data;
  const { db } = await createAdminClient();
  const stored = data.id ? await readContent(db, data.id) : null;
  if (data.id && stored?.big_event_id !== bigEventId) {
    return refuse("not_found");
  }
  if (stored && stored.kind !== data.kind) {
    return refuse("invalid");
  }
  const plan = planContentSave(data, stored);
  if (!plan) {
    return refuse("invalid");
  }

  const columns = { ...plan.columns, updated_by: ctx.userId };
  let id: string;
  if (stored) {
    await db.updateRow(DATABASE_ID, CONTENT, stored.$id, columns);
    id = stored.$id;
  } else {
    const siblings = await listEventContent(db, bigEventId, data.kind);
    const row = await db.createRow(DATABASE_ID, CONTENT, ID.unique(), {
      ...columns,
      big_event_id: bigEventId,
      kind: data.kind,
      sort: nextSort(siblings),
    });
    id = row.$id;
  }

  const fill = plan.fill;
  if (fill) {
    scheduleContentTranslation({
      enabled: true,
      task: async () => {
        // Fresh admin client: the request that scheduled this is done.
        const { db: fresh } = await createAdminClient();
        await fillContentLanguage(fresh, translateContentFields, id, fill);
      },
    });
  }
  await logAuditEvent(ctx, "big_event.content.save", {
    payload: { big_event_id: bigEventId, created: !stored, kind: data.kind },
    resourceId: id,
    resourceType: RESOURCE_TYPE,
  });
  revalidateBigEvent(bigEventId);
  return { id, ok: true };
}

export async function deleteContent(
  id: string
): Promise<{ ok: true } | Refusal<"no_access" | "not_found">> {
  const ctx = await requireAuth();
  if (!contentIdSchema.safeParse(id).success) {
    return refuse("not_found");
  }
  const { db } = await createAdminClient();
  const stored = await readContent(db, id);
  if (!stored) {
    return refuse("not_found");
  }
  if (!(await editableBigEvent(stored.big_event_id))) {
    return refuse("no_access");
  }
  await db.deleteRow(DATABASE_ID, CONTENT, id);
  await logAuditEvent(ctx, "big_event.content.delete", {
    payload: { big_event_id: stored.big_event_id, kind: stored.kind },
    resourceId: id,
    resourceType: RESOURCE_TYPE,
  });
  revalidateBigEvent(stored.big_event_id);
  return { ok: true };
}

/**
 * Moves an item one place up or down among its kind by swapping `sort` with
 * its neighbour. The programme follows the clock, so it is `invalid` there.
 */
export async function moveContent(
  id: string,
  direction: MoveDirection
): Promise<{ ok: true } | Refusal<"invalid" | "no_access" | "not_found">> {
  const ctx = await requireAuth();
  if (!contentIdSchema.safeParse(id).success) {
    return refuse("not_found");
  }
  const { db } = await createAdminClient();
  const stored = await readContent(db, id);
  if (!stored) {
    return refuse("not_found");
  }
  if (!(await editableBigEvent(stored.big_event_id))) {
    return refuse("no_access");
  }
  if (
    stored.kind === "programme" ||
    !(direction === "up" || direction === "down")
  ) {
    return refuse("invalid");
  }
  const siblings = await listEventContent(db, stored.big_event_id, stored.kind);
  const writes = moveSorts(siblings, id, direction);
  if (writes.length === 0) {
    return { ok: true };
  }
  await Promise.all(
    writes.map((write) =>
      db.updateRow(DATABASE_ID, CONTENT, write.id, { sort: write.sort })
    )
  );
  await logAuditEvent(ctx, "big_event.content.move", {
    payload: {
      big_event_id: stored.big_event_id,
      direction,
      kind: stored.kind,
    },
    resourceId: id,
    resourceType: RESOURCE_TYPE,
  });
  revalidateBigEvent(stored.big_event_id);
  return { ok: true };
}

/**
 * Turns one of the checklist's automatic items on or off (C7). Writes only
 * that column, so a page opened before someone changed the settings can't
 * put the old settings back (ruling R18).
 */
export async function setChecklistSwitch(
  bigEventId: string,
  key: ChecklistSwitch,
  value: boolean
): Promise<{ ok: true } | Refusal<"no_access" | "not_found">> {
  const ctx = await requireAuth();
  const flip = checklistSwitchSchema.parse({ key, value });
  const found = await getBigEvent(bigEventId);
  if (!found) {
    return refuse("not_found");
  }
  if (!canEditBigEventSettings(found.access)) {
    return refuse("no_access");
  }
  const { db } = await createAdminClient();
  await db.updateRow(DATABASE_ID, BIG_EVENT_TABLES.events, bigEventId, {
    [flip.key]: flip.value,
  });
  await logAuditEvent(ctx, "big_event.content.checklist_switch", {
    payload: { big_event_id: bigEventId, key: flip.key, value: flip.value },
    resourceId: bigEventId,
    resourceType: "big_event",
  });
  revalidateBigEvent(bigEventId);
  return { ok: true };
}

/**
 * "Preview as" (spec D8): the people and buses the caller may see (C12),
 * with names and ids only.
 */
export async function listPreviewChoices(
  bigEventId: string
): Promise<({ ok: true } & PreviewChoices) | Refusal<"no_access">> {
  const found = await getBigEvent(bigEventId);
  if (!found) {
    return refuse("no_access");
  }
  const { db } = await createAdminClient();
  const choices = await loadPreviewChoices(db, found.event, found.access);
  return { ...choices, ok: true };
}

/**
 * The participant screen as one person, or "someone on Bus 2", sees it at
 * `at` (spec D8), by the same rules students get (ruling R9). Anyone with
 * access to the big event may preview, but only people and buses they may
 * see (C12), and only names from campuses they may see (R21). Returns the
 * screen's view only, never rows.
 */
export async function previewParticipantView(
  bigEventId: string,
  as: PreviewAs,
  at: string,
  locale: "no" | "en"
): Promise<
  | { ok: true; view: ParticipantView }
  | Refusal<"invalid" | "no_access" | "not_found">
> {
  const found = await getBigEvent(bigEventId);
  if (!found) {
    return refuse("no_access");
  }
  const parsed = previewRequestSchema.safeParse({ as, at, locale });
  if (!parsed.success) {
    return refuse("invalid");
  }
  const { db } = await createAdminClient();
  const who = await resolvePreviewAs(
    db,
    found.event,
    found.access,
    parsed.data.as
  );
  if (!who.ok) {
    return refuse(who.error);
  }
  const view = await loadParticipantView({
    db,
    event: found.event,
    locale: parsed.data.locale,
    // Roommates and buddies from campuses the caller can't see stay
    // unnamed (ruling R21).
    nameCampuses: nameCampusFilter(found.access) ?? undefined,
    now: new Date(parsed.data.at),
    participant: who.participant,
  });
  return { ok: true, view };
}
