import type { ContentKind } from "@repo/shared/big-events/tables";
import { z } from "zod";

/**
 * What the Content tab saves (Stage 4 C1): one shape per kind, in the
 * language the organizer wrote in (`lang`), and optionally the other
 * language as edited under "Other language" (`other`). Lengths follow the
 * `big_event_content` columns. Client-safe: the forms validate with it too.
 */

export const CONTENT_LANGS = ["no", "en"] as const;
export type ContentLang = (typeof CONTENT_LANGS)[number];

export const otherLang = (lang: ContentLang): ContentLang =>
  lang === "no" ? "en" : "no";

/** The longest text each field takes (the column sizes; `body` is a cap). */
export const CONTENT_LIMITS = {
  body: 50_000,
  email: 320,
  name: 200,
  note: 500,
  phone: 40,
  place: 200,
  title: 300,
  url: 1000,
} as const;

/** Text written per language, stored as `<field>_no` and `<field>_en`. */
export type ContentTextField = "body" | "note" | "place" | "title";

/**
 * Each kind's per-language text. Contacts' `title` is the role and links'
 * the label; names, phones, emails and URLs have one value for both.
 */
export const CONTENT_TEXT_FIELDS = {
  checklist: ["title"],
  contact: ["title"],
  info: ["title", "body"],
  link: ["title"],
  programme: ["title", "place", "note"],
} as const satisfies Record<ContentKind, readonly ContentTextField[]>;

const text = (max: number) => z.string().trim().max(max).default("");
const required = (max: number) => z.string().trim().min(1).max(max);
const dateTime = z.iso.datetime({ offset: true });
/** Links may open a web page, an email or a call (ruling R11). */
const LINK_PROTOCOL = /^(https?|mailto|tel)$/;

const title = text(CONTENT_LIMITS.title);
const titleOnly = z.object({ title });

const programmeInput = z
  .object({
    ends_at: dateTime.nullable().optional(),
    kind: z.literal("programme"),
    note: text(CONTENT_LIMITS.note),
    other: z
      .object({
        note: text(CONTENT_LIMITS.note),
        place: text(CONTENT_LIMITS.place),
        title,
      })
      .optional(),
    place: text(CONTENT_LIMITS.place),
    starts_at: dateTime,
    title: required(CONTENT_LIMITS.title),
  })
  .refine(
    (value) =>
      !value.ends_at || Date.parse(value.ends_at) > Date.parse(value.starts_at),
    { message: "The end must be after the start", path: ["ends_at"] }
  );

const checklistInput = z.object({
  kind: z.literal("checklist"),
  other: titleOnly.optional(),
  title: required(CONTENT_LIMITS.title),
});

const infoInput = z.object({
  body: text(CONTENT_LIMITS.body),
  kind: z.literal("info"),
  other: z.object({ body: text(CONTENT_LIMITS.body), title }).optional(),
  title: required(CONTENT_LIMITS.title),
});

const contactInput = z.object({
  email: z
    .string()
    .trim()
    .pipe(z.union([z.literal(""), z.email().max(CONTENT_LIMITS.email)]))
    .default(""),
  emergency: z.boolean().default(false),
  kind: z.literal("contact"),
  name: required(CONTENT_LIMITS.name),
  other: titleOnly.optional(),
  phone: text(CONTENT_LIMITS.phone),
  title,
});

const linkInput = z.object({
  kind: z.literal("link"),
  other: titleOnly.optional(),
  title,
  url: z
    .string()
    .trim()
    .max(CONTENT_LIMITS.url)
    .pipe(z.url({ protocol: LINK_PROTOCOL })),
});

/** One content item as the form sends it, without its id and language. */
export const contentInputSchema = z.discriminatedUnion("kind", [
  programmeInput,
  checklistInput,
  infoInput,
  contactInput,
  linkInput,
]);

/** An item's row id. */
export const contentIdSchema = z.string().min(1).max(36);

/** What `saveContent` takes: the item, its id when editing, and `lang`. */
export const contentSaveSchema = contentInputSchema.and(
  z.object({
    id: contentIdSchema.optional(),
    lang: z.enum(CONTENT_LANGS),
  })
);

export type ContentInput = z.input<typeof contentInputSchema>;
export type ContentSaveInput = z.input<typeof contentSaveSchema>;
export type ParsedContentSave = z.output<typeof contentSaveSchema>;

/** The checklist's automatic items, switched on the big event (C7). */
export const CHECKLIST_SWITCHES = [
  "checklist_ticket",
  "checklist_membership",
] as const;
export type ChecklistSwitch = (typeof CHECKLIST_SWITCHES)[number];

/** One switch flip, as `setChecklistSwitch` takes it. */
export const checklistSwitchSchema = z.object({
  key: z.enum(CHECKLIST_SWITCHES),
  value: z.boolean(),
});
