import type { ContentKind } from "@repo/shared/big-events/tables";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { PortalButton } from "../../../../_components/portal-button";
import { SERIF_STACK, STUDIO } from "../../../../_components/studio";

/** The Content tab's shared pieces: sections, row buttons and the badge. */

export function IconButton({
  children,
  disabled,
  label,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className="rounded-md p-1.5 transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
      disabled={disabled}
      onClick={onClick}
      style={{ color: STUDIO.ink3 }}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

interface ItemActionsProps {
  /** Up and down, for every kind but the programme (it follows the clock). */
  move?: {
    first: boolean;
    last: boolean;
    onMove: (direction: "down" | "up") => void;
  };
  name: string;
  onDelete: () => void;
  onEdit: () => void;
  pending: boolean;
}

/** A row's move, edit and delete buttons, named after the item. */
export function ItemActions({
  move,
  name,
  onDelete,
  onEdit,
  pending,
}: ItemActionsProps) {
  const t = useTranslations("adminPortal.bigEvents.content.actions");
  return (
    <div className="-my-1 flex shrink-0">
      {move && (
        <>
          <IconButton
            disabled={pending || move.first}
            label={t("up", { name })}
            onClick={() => move.onMove("up")}
          >
            <ArrowUp aria-hidden size={15} />
          </IconButton>
          <IconButton
            disabled={pending || move.last}
            label={t("down", { name })}
            onClick={() => move.onMove("down")}
          >
            <ArrowDown aria-hidden size={15} />
          </IconButton>
        </>
      )}
      <IconButton label={t("edit", { name })} onClick={onEdit}>
        <Pencil aria-hidden size={15} />
      </IconButton>
      <IconButton label={t("delete", { name })} onClick={onDelete}>
        <Trash2 aria-hidden size={15} />
      </IconButton>
    </div>
  );
}

/** "Automatically translated": the text in this language came from the machine. */
export function AutoBadge() {
  const t = useTranslations("adminPortal.bigEvents.content.dialog");
  return (
    <span
      className="rounded-full px-2 py-0.5 font-medium text-[11px]"
      style={{ background: STUDIO.paper3, color: STUDIO.ink2 }}
    >
      {t("autoTranslated")}
    </span>
  );
}

/** A small round label in a row, e.g. "Emergency". */
export function RowBadge({ children }: { children: ReactNode }) {
  return (
    <span
      className="rounded-full px-2 py-0.5 font-medium text-[11px]"
      style={{
        background: "rgba(107,30,30,0.08)",
        color: STUDIO.claret,
      }}
    >
      {children}
    </span>
  );
}

interface ContentSectionProps {
  children: ReactNode;
  kind: ContentKind;
  /** Absent for callers who may only read. */
  onAdd?: () => void;
}

/** One kind's section: heading, a line of help, "Add" and its items. */
export function ContentSection({ children, kind, onAdd }: ContentSectionProps) {
  const t = useTranslations("adminPortal.bigEvents.content");
  const headingId = `content-${kind}`;
  return (
    <section aria-labelledby={headingId}>
      <div
        className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b pb-3"
        style={{ borderColor: STUDIO.rule }}
      >
        <div className="min-w-0">
          <h2
            className="text-3xl leading-none"
            id={headingId}
            style={{ color: STUDIO.ink, fontFamily: SERIF_STACK }}
          >
            {t(`sections.${kind}`)}
          </h2>
          <p className="mt-2 text-sm" style={{ color: STUDIO.ink3 }}>
            {t(`help.${kind}`)}
          </p>
        </div>
        {onAdd && (
          <PortalButton onClick={onAdd} size="sm">
            <Plus aria-hidden size={14} />
            {t(`add.${kind}`)}
          </PortalButton>
        )}
      </div>
      {children}
    </section>
  );
}

/** "Nothing yet" for an empty list. */
export function EmptyLine({ kind }: { kind: ContentKind }) {
  const t = useTranslations("adminPortal.bigEvents.content.empty");
  return (
    <p className="text-sm" style={{ color: STUDIO.ink4 }}>
      {t(kind)}
    </p>
  );
}

/** Updates have no editor here: they are the messages sent from Messages (D8). */
export function UpdatesNote({ bigEventId }: { bigEventId: string }) {
  const t = useTranslations("adminPortal.bigEvents.content");
  return (
    <section aria-labelledby="content-updates">
      <h2
        className="border-b pb-3 text-3xl leading-none"
        id="content-updates"
        style={{
          borderColor: STUDIO.rule,
          color: STUDIO.ink,
          fontFamily: SERIF_STACK,
        }}
      >
        {t("sections.updates")}
      </h2>
      <p className="mt-4 text-sm" style={{ color: STUDIO.ink2 }}>
        {t("updates")}{" "}
        <Link
          className="font-medium underline underline-offset-2"
          href={`/big-events/${bigEventId}/messages`}
          style={{ color: STUDIO.claret }}
        >
          {t("openMessages")}
        </Link>
      </p>
    </section>
  );
}
