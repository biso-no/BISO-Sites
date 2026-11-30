import type { ContentKind } from "@repo/shared/big-events/tables";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import {
  CONTENT_LIMITS,
  type ContentTextField,
} from "@/lib/big-events/content/schema";
import { DescriptionBlockEditor } from "../../../../_components/description-block-editor";
import {
  PortalField,
  PortalInput,
  PortalTextarea,
} from "../../../../_components/portal-fields";
import { STUDIO } from "../../../../_components/studio";
import type { ContentTexts } from "./content-form";
import { AutoBadge } from "./content-ui";

/** What `title` is called per kind: a contact's role, a link's text. */
const TITLE_LABEL = {
  checklist: "task",
  contact: "role",
  info: "title",
  link: "label",
  programme: "title",
} as const satisfies Record<ContentKind, string>;

const TITLE_HINT: Partial<Record<ContentKind, "labelHelp" | "roleHelp">> = {
  contact: "roleHelp",
  link: "labelHelp",
};

/** Kinds whose title must be written in the organizer's language. */
const TITLE_REQUIRED: ReadonlySet<ContentKind> = new Set([
  "checklist",
  "info",
  "programme",
]);

/** Error sentences by field key (`title`, `other.title`, …). */
export type FieldErrors = Partial<Record<string, string>>;

interface TextFieldsProps {
  errors: FieldErrors;
  fields: readonly ContentTextField[];
  kind: ContentKind;
  onChange: (field: ContentTextField, value: string) => void;
  /** The other language's fields, under "Other language". */
  other?: boolean;
  texts: ContentTexts;
}

/** The text an item has in one language: title, place, note or a page. */
export function TextFields({
  errors,
  fields,
  kind,
  onChange,
  other = false,
  texts,
}: TextFieldsProps) {
  const t = useTranslations("adminPortal.bigEvents.content.dialog");
  const visible = (field: ContentTextField) =>
    t(`fields.${field === "title" ? TITLE_LABEL[kind] : field}`);
  // The other language's fields say which language they are in.
  const named = (field: ContentTextField) =>
    other ? t("otherField", { field: visible(field) }) : visible(field);

  return fields.map((field) => {
    const key = other ? `other.${field}` : field;
    const error = errors[key];
    if (field === "body") {
      return (
        <fieldset className="flex min-w-0 flex-col gap-1.5" key={key}>
          <legend
            className="mb-1.5 font-medium text-[11px] uppercase tracking-[0.06em]"
            style={{ color: STUDIO.ink3 }}
          >
            {visible(field)}
          </legend>
          <DescriptionBlockEditor
            onChange={(value) => onChange(field, value)}
            placeholder={t("fields.bodyPlaceholder")}
            value={texts.body}
          />
          {error && (
            <p className="text-xs" style={{ color: STUDIO.claret }}>
              {error}
            </p>
          )}
        </fieldset>
      );
    }
    if (field === "note") {
      return (
        <PortalField error={error} key={key} label={visible(field)}>
          <PortalTextarea
            aria-label={named(field)}
            error={Boolean(error)}
            maxLength={CONTENT_LIMITS.note}
            onChange={(event) => onChange(field, event.target.value)}
            rows={3}
            value={texts.note}
          />
        </PortalField>
      );
    }
    const hint = field === "title" ? TITLE_HINT[kind] : undefined;
    return (
      <PortalField
        error={error}
        hint={hint && t(`fields.${hint}`)}
        key={key}
        label={visible(field)}
        required={!other && field === "title" && TITLE_REQUIRED.has(kind)}
      >
        <PortalInput
          aria-label={named(field)}
          autoComplete="off"
          error={Boolean(error)}
          maxLength={CONTENT_LIMITS[field]}
          onChange={(event) => onChange(field, event.target.value)}
          type="text"
          value={texts[field]}
        />
      </PortalField>
    );
  });
}

/**
 * "Other language": the other language's fields, which the background
 * fill keeps up to date until someone changes them by hand (C2).
 */
export function OtherLanguage({
  auto,
  children,
}: {
  /** The other language was filled by the machine. */
  auto: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("adminPortal.bigEvents.content.dialog");
  return (
    <details
      className="rounded-xl px-4 py-3"
      style={{ border: `0.5px solid ${STUDIO.rule2}` }}
    >
      <summary
        className="cursor-pointer font-medium text-sm"
        style={{ color: STUDIO.ink2 }}
      >
        <span className="mr-2">{t("otherLanguage")}</span>
        {auto && <AutoBadge />}
      </summary>
      <p className="mt-2 text-xs leading-5" style={{ color: STUDIO.ink3 }}>
        {t("autoHelp")}
      </p>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </details>
  );
}
