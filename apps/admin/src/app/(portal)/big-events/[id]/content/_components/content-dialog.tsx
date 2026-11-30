"use client";

import type { ContentKind } from "@repo/shared/big-events/tables";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import type { ContentItem } from "@/lib/big-events/content/items";
import {
  CONTENT_TEXT_FIELDS,
  type ContentLang,
  type ContentTextField,
  otherLang,
} from "@/lib/big-events/content/schema";
import { saveContent } from "../../../../_actions/big-event-content";
import { PortalButton } from "../../../../_components/portal-button";
import { SERIF_STACK, STUDIO } from "../../../../_components/studio";
import {
  type ContentForm,
  contentFormFrom,
  contentProblems,
  emptyContentForm,
  toContentInput,
} from "./content-form";
import { AutoBadge } from "./content-ui";
import {
  ContactFields,
  ProgrammeTimes,
  type UpdateForm,
  UrlField,
} from "./kind-fields";
import { type FieldErrors, OtherLanguage, TextFields } from "./text-fields";
import { useContentAction } from "./use-content-action";

interface ContentDialogProps {
  bigEventId: string;
  /** The item being edited; null when adding one. */
  item: ContentItem | null;
  kind: ContentKind;
  /** The admin's language: what the organizer writes in (C2). */
  lang: ContentLang;
  onClose: () => void;
}

/**
 * Add or edit one item, in the admin's language. "Other language" shows the
 * other language's text, which is sent only when it was changed here, so the
 * background fill keeps machine text current until someone edits it.
 */
export function ContentDialog({
  bigEventId,
  item,
  kind,
  lang,
  onClose,
}: ContentDialogProps) {
  const t = useTranslations("adminPortal.bigEvents.content");
  const tc = useTranslations("adminPortal.common");
  const [form, setForm] = useState<ContentForm>(() =>
    item ? contentFormFrom(item, lang) : emptyContentForm(kind)
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const { pending, run } = useContentAction();
  const fields = CONTENT_TEXT_FIELDS[kind];

  const update: UpdateForm = (key, value) =>
    setForm((prev) => ({ ...prev, [key]: value }));
  const setOwn = (field: ContentTextField, value: string) =>
    setForm((prev) => ({ ...prev, own: { ...prev.own, [field]: value } }));
  const setOther = (field: ContentTextField, value: string) =>
    setForm((prev) => ({
      ...prev,
      other: { ...prev.other, [field]: value },
      otherEdited: true,
    }));
  const ownText = (only: readonly ContentTextField[]) => (
    <TextFields
      errors={errors}
      fields={only}
      kind={kind}
      onChange={setOwn}
      texts={form.own}
    />
  );
  const kindProps = { errors, form, update };

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problems = Object.entries(contentProblems(form));
    if (problems.length > 0) {
      setErrors(
        Object.fromEntries(
          problems.map(([key, problem]) => [key, t(`dialog.errors.${problem}`)])
        )
      );
      return;
    }
    setErrors({});
    const input = toContentInput(form);
    run(
      () =>
        saveContent(bigEventId, {
          ...input,
          ...(item ? { id: item.id } : {}),
          lang,
        }),
      {
        onSuccess: onClose,
        success: item ? t("dialog.saved") : t("dialog.added"),
      }
    );
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!(open || pending)) {
          onClose();
        }
      }}
      open
    >
      <DialogContent
        className="max-h-[90vh] overflow-y-auto border-[#e5dcca] bg-[#fffdf8] sm:max-w-2xl sm:rounded-2xl"
        style={{ color: STUDIO.ink }}
      >
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={handleSubmit}
        >
          <DialogHeader>
            <DialogTitle
              className="break-words font-normal text-[26px] leading-tight"
              style={{ fontFamily: SERIF_STACK }}
            >
              {item ? t(`edit.${kind}`) : t(`add.${kind}`)}
            </DialogTitle>
            <DialogDescription style={{ color: STUDIO.ink3 }}>
              <span className="mr-2">{t("dialog.writeIn")}</span>
              {item?.auto_lang === lang && <AutoBadge />}
            </DialogDescription>
          </DialogHeader>

          {kind === "programme" && (
            <>
              {ownText(["title"])}
              <ProgrammeTimes {...kindProps} />
              {ownText(["place", "note"])}
            </>
          )}
          {(kind === "checklist" || kind === "info") && ownText(fields)}
          {kind === "contact" && (
            <ContactFields {...kindProps} role={ownText(fields)} />
          )}
          {kind === "link" && (
            <>
              {ownText(fields)}
              <UrlField {...kindProps} />
            </>
          )}

          <OtherLanguage
            auto={item?.auto_lang === otherLang(lang) && !form.otherEdited}
          >
            <TextFields
              errors={errors}
              fields={fields}
              kind={kind}
              onChange={setOther}
              other
              texts={form.other}
            />
          </OtherLanguage>

          <DialogFooter className="gap-2">
            <PortalButton disabled={pending} onClick={onClose} variant="ghost">
              {tc("cancel")}
            </PortalButton>
            <PortalButton loading={pending} type="submit" variant="primary">
              {item ? t("dialog.save") : t("dialog.add")}
            </PortalButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
