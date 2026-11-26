import { useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";
import { CONTENT_LIMITS } from "@/lib/big-events/content/schema";
import {
  PortalField,
  PortalInput,
} from "../../../../_components/portal-fields";
import { STUDIO } from "../../../../_components/studio";
import type { ContentForm } from "./content-form";
import type { FieldErrors } from "./text-fields";

/** Sets one of the form's own fields. */
export type UpdateForm = <K extends keyof ContentForm>(
  key: K,
  value: ContentForm[K]
) => void;

interface KindFieldsProps {
  errors: FieldErrors;
  form: ContentForm;
  update: UpdateForm;
}

function DateTimeField({
  date,
  error,
  hint,
  label,
  onDate,
  onTime,
  required,
  time,
}: {
  date: string;
  error?: string;
  hint?: string;
  label: string;
  onDate: (value: string) => void;
  onTime: (value: string) => void;
  required?: boolean;
  time: string;
}) {
  const t = useTranslations("adminPortal.bigEvents.content.dialog.fields");
  return (
    <PortalField error={error} hint={hint} label={label} required={required}>
      <div className="grid grid-cols-[1fr_7rem] gap-2">
        <PortalInput
          aria-label={`${label}: ${t("date")}`}
          error={Boolean(error)}
          onChange={(event) => onDate(event.target.value)}
          type="date"
          value={date}
        />
        <PortalInput
          aria-label={`${label}: ${t("time")}`}
          error={Boolean(error)}
          onChange={(event) => onTime(event.target.value)}
          type="time"
          value={time}
        />
      </div>
    </PortalField>
  );
}

/** A programme item's start and optional end, as Oslo date and time. */
export function ProgrammeTimes({ errors, form, update }: KindFieldsProps) {
  const t = useTranslations("adminPortal.bigEvents.content.dialog.fields");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <DateTimeField
        date={form.startDate}
        error={errors.starts_at}
        label={t("starts")}
        onDate={(value) => update("startDate", value)}
        onTime={(value) => update("startTime", value)}
        required
        time={form.startTime}
      />
      <DateTimeField
        date={form.endDate}
        error={errors.ends_at}
        hint={t("endsHelp")}
        label={t("ends")}
        onDate={(value) => update("endDate", value)}
        onTime={(value) => update("endTime", value)}
        time={form.endTime}
      />
    </div>
  );
}

/** A contact's name, role, phone, email and whether to call them in an emergency. */
export function ContactFields({
  errors,
  form,
  role,
  update,
}: KindFieldsProps & { role: ReactNode }) {
  const t = useTranslations("adminPortal.bigEvents.content.dialog.fields");
  const id = useId();
  return (
    <>
      <PortalField error={errors.name} label={t("name")} required>
        <PortalInput
          aria-label={t("name")}
          autoComplete="off"
          error={Boolean(errors.name)}
          maxLength={CONTENT_LIMITS.name}
          onChange={(event) => update("name", event.target.value)}
          type="text"
          value={form.name}
        />
      </PortalField>
      {role}
      <div className="grid gap-4 sm:grid-cols-2">
        <PortalField error={errors.phone} label={t("phone")}>
          <PortalInput
            aria-label={t("phone")}
            autoComplete="off"
            error={Boolean(errors.phone)}
            maxLength={CONTENT_LIMITS.phone}
            onChange={(event) => update("phone", event.target.value)}
            type="tel"
            value={form.phone}
          />
        </PortalField>
        <PortalField error={errors.email} label={t("email")}>
          <PortalInput
            aria-label={t("email")}
            autoComplete="off"
            error={Boolean(errors.email)}
            maxLength={CONTENT_LIMITS.email}
            onChange={(event) => update("email", event.target.value)}
            type="email"
            value={form.email}
          />
        </PortalField>
      </div>
      <div className="flex items-start gap-3">
        <input
          aria-describedby={`${id}-help`}
          checked={form.emergency}
          className="mt-1 size-4 accent-[#6b1e1e]"
          id={id}
          onChange={(event) => update("emergency", event.target.checked)}
          type="checkbox"
        />
        <div>
          <label
            className="font-medium text-sm"
            htmlFor={id}
            style={{ color: STUDIO.ink }}
          >
            {t("emergency")}
          </label>
          <p
            className="text-xs leading-5"
            id={`${id}-help`}
            style={{ color: STUDIO.ink3 }}
          >
            {t("emergencyHelp")}
          </p>
        </div>
      </div>
    </>
  );
}

/** Where a link goes. */
export function UrlField({ errors, form, update }: KindFieldsProps) {
  const t = useTranslations("adminPortal.bigEvents.content.dialog.fields");
  return (
    <PortalField
      error={errors.url}
      hint={t("urlHelp")}
      label={t("url")}
      required
    >
      <PortalInput
        aria-label={t("url")}
        autoComplete="off"
        error={Boolean(errors.url)}
        maxLength={CONTENT_LIMITS.url}
        onChange={(event) => update("url", event.target.value)}
        type="url"
        value={form.url}
      />
    </PortalField>
  );
}
