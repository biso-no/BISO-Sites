import { useTranslations } from "next-intl";
import type { ContentItem } from "@/lib/big-events/content/items";
import type { ContentLang } from "@/lib/big-events/content/schema";
import { STUDIO, studioSurface } from "../../../../_components/studio";
import { itemName, programmeDays, programmeTime, textIn } from "./content-text";
import { EmptyLine, ItemActions } from "./content-ui";

interface ProgrammeListProps {
  /** Absent for callers who may only read. */
  actions?: {
    onDelete: (item: ContentItem) => void;
    onEdit: (item: ContentItem) => void;
  };
  /** Programme items, in start order. */
  items: ContentItem[];
  lang: ContentLang;
}

/** The programme by Oslo day: time, title and place of each item. */
export function ProgrammeList({ actions, items, lang }: ProgrammeListProps) {
  const t = useTranslations("adminPortal.bigEvents.content");
  if (items.length === 0) {
    return <EmptyLine kind="programme" />;
  }
  return (
    <div className="flex flex-col gap-5">
      {programmeDays(items, lang).map((day) => (
        <div key={day.day}>
          <h3
            className="mb-2 font-medium text-[13px] uppercase tracking-[0.06em]"
            style={{ color: STUDIO.ink3 }}
          >
            {day.heading}
          </h3>
          <ul className="flex flex-col gap-2">
            {day.items.map((item) => {
              const name = itemName(item, lang) || t("untitled");
              const place = textIn(item, "place", lang);
              return (
                <li
                  className="flex items-start justify-between gap-3 rounded-xl px-4 py-3"
                  key={item.id}
                  style={studioSurface}
                >
                  <div className="flex min-w-0 gap-4">
                    <span
                      className="w-24 shrink-0 text-sm tabular-nums"
                      style={{ color: STUDIO.ink2 }}
                    >
                      {programmeTime(item)}
                    </span>
                    <div className="min-w-0">
                      <p
                        className="break-words font-medium text-sm"
                        style={{ color: STUDIO.ink }}
                      >
                        {name}
                      </p>
                      {place && (
                        <p
                          className="mt-0.5 break-words text-xs"
                          style={{ color: STUDIO.ink3 }}
                        >
                          {place}
                        </p>
                      )}
                    </div>
                  </div>
                  {actions && (
                    <ItemActions
                      name={name}
                      onDelete={() => actions.onDelete(item)}
                      onEdit={() => actions.onEdit(item)}
                      pending={false}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
