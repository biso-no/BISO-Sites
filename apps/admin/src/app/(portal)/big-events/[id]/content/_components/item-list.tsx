import type { ContentKind } from "@repo/shared/big-events/tables";
import { useTranslations } from "next-intl";
import type {
  ContentItem,
  MoveDirection,
} from "@/lib/big-events/content/items";
import type { ContentLang } from "@/lib/big-events/content/schema";
import { STUDIO, studioSurface } from "../../../../_components/studio";
import { itemName, textIn } from "./content-text";
import { EmptyLine, ItemActions, RowBadge } from "./content-ui";

interface ItemListProps {
  /** Absent for callers who may only read. */
  actions?: {
    onDelete: (item: ContentItem) => void;
    onEdit: (item: ContentItem) => void;
    onMove: (item: ContentItem, direction: MoveDirection) => void;
    pending: boolean;
  };
  /** This kind's items, in the order the organizers set. */
  items: ContentItem[];
  kind: Exclude<ContentKind, "programme">;
  lang: ContentLang;
}

/** The line under a contact or link: how to reach them, where it goes. */
function detailsOf(item: ContentItem, lang: ContentLang): string[] {
  if (item.kind === "contact") {
    return [textIn(item, "title", lang), item.phone, item.email].filter(
      (part): part is string => Boolean(part)
    );
  }
  if (item.kind === "link" && textIn(item, "title", lang)) {
    return [item.url ?? ""];
  }
  return [];
}

/** Checklist items, info pages, contacts or links, with up and down. */
export function ItemList({ actions, items, kind, lang }: ItemListProps) {
  const t = useTranslations("adminPortal.bigEvents.content");
  if (items.length === 0) {
    return <EmptyLine kind={kind} />;
  }
  return (
    <ol className="flex flex-col gap-2">
      {items.map((item, index) => {
        const name = itemName(item, lang) || t("untitled");
        const details = detailsOf(item, lang);
        return (
          <li
            className="flex items-start justify-between gap-3 rounded-xl px-4 py-3"
            key={item.id}
            style={studioSurface}
          >
            <div className="min-w-0">
              <p
                className="flex flex-wrap items-center gap-2 break-words font-medium text-sm"
                style={{ color: STUDIO.ink }}
              >
                <span className="min-w-0 break-words">{name}</span>
                {item.kind === "contact" && item.emergency && (
                  <RowBadge>{t("emergency")}</RowBadge>
                )}
              </p>
              {details.length > 0 && (
                <p
                  className="mt-0.5 break-all text-xs"
                  style={{ color: STUDIO.ink3 }}
                >
                  {details.join(" · ")}
                </p>
              )}
            </div>
            {actions && (
              <ItemActions
                move={{
                  first: index === 0,
                  last: index === items.length - 1,
                  onMove: (direction) => actions.onMove(item, direction),
                }}
                name={name}
                onDelete={() => actions.onDelete(item)}
                onEdit={() => actions.onEdit(item)}
                pending={actions.pending}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
