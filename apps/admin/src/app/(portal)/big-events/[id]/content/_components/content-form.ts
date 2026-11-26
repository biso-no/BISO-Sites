import type { ContentKind } from "@repo/shared/big-events/tables";
import type { ContentItem } from "@/lib/big-events/content/items";
import {
  type ContentInput,
  type ContentLang,
  type ContentTextField,
  contentInputSchema,
  otherLang,
} from "@/lib/big-events/content/schema";
import { joinOsloDateTime, splitOsloDateTime } from "@/lib/big-events/dates";

/**
 * The Content dialog's form (Stage 4 C1/C2): the organizer's own language,
 * the other language as shown under "Other language", and the kind's other
 * fields. Programme times are Oslo date and time inputs, sent as UTC ISO.
 * Pure and client-safe.
 */

export type ContentTexts = Record<ContentTextField, string>;

export interface ContentForm {
  email: string;
  emergency: boolean;
  endDate: string;
  endTime: string;
  kind: ContentKind;
  name: string;
  other: ContentTexts;
  /** The other language was changed by hand: only then is it sent. */
  otherEdited: boolean;
  own: ContentTexts;
  phone: string;
  startDate: string;
  startTime: string;
  url: string;
}

const NO_TEXTS: ContentTexts = { body: "", note: "", place: "", title: "" };

export function emptyContentForm(kind: ContentKind): ContentForm {
  return {
    email: "",
    emergency: false,
    endDate: "",
    endTime: "",
    kind,
    name: "",
    other: { ...NO_TEXTS },
    otherEdited: false,
    own: { ...NO_TEXTS },
    phone: "",
    startDate: "",
    startTime: "",
    url: "",
  };
}

function textsIn(item: ContentItem, lang: ContentLang): ContentTexts {
  return {
    body: item[`body_${lang}`] ?? "",
    note: item[`note_${lang}`] ?? "",
    place: item[`place_${lang}`] ?? "",
    title: item[`title_${lang}`] ?? "",
  };
}

/** The form for editing a stored item, in the admin's language `lang`. */
export function contentFormFrom(
  item: ContentItem,
  lang: ContentLang
): ContentForm {
  const start = splitOsloDateTime(item.starts_at);
  const end = splitOsloDateTime(item.ends_at);
  return {
    email: item.email ?? "",
    emergency: item.emergency ?? false,
    endDate: end.date,
    endTime: end.time,
    kind: item.kind,
    name: item.name ?? "",
    other: textsIn(item, otherLang(lang)),
    otherEdited: false,
    own: textsIn(item, lang),
    phone: item.phone ?? "",
    startDate: start.date,
    startTime: start.time,
    url: item.url ?? "",
  };
}

/** The item as `saveContent` takes it, without its id and language. */
export function toContentInput(form: ContentForm): ContentInput {
  const { own } = form;
  const other = form.otherEdited ? form.other : null;
  switch (form.kind) {
    case "programme":
      return {
        ends_at: joinOsloDateTime(form.endDate, form.endTime) || null,
        kind: "programme",
        note: own.note,
        place: own.place,
        starts_at: joinOsloDateTime(form.startDate, form.startTime),
        title: own.title,
        ...(other && {
          other: { note: other.note, place: other.place, title: other.title },
        }),
      };
    case "checklist":
      return {
        kind: "checklist",
        title: own.title,
        ...(other && { other: { title: other.title } }),
      };
    case "info":
      return {
        body: own.body,
        kind: "info",
        title: own.title,
        ...(other && { other: { body: other.body, title: other.title } }),
      };
    case "contact":
      return {
        email: form.email,
        emergency: form.emergency,
        kind: "contact",
        name: form.name,
        phone: form.phone,
        title: own.title,
        ...(other && { other: { title: other.title } }),
      };
    case "link":
      return {
        kind: "link",
        title: own.title,
        url: form.url,
        ...(other && { other: { title: other.title } }),
      };
    default:
      throw new Error("Unknown content kind");
  }
}

/** Why a field can't be saved; each has a sentence in the copy. */
export type FieldProblem =
  | "body"
  | "email"
  | "ends_at"
  | "required"
  | "starts_at"
  | "tooLong"
  | "url";

/** Problems by field: `title`, `ends_at`, `other.title` and the like. */
export type FieldProblems = Partial<Record<string, FieldProblem>>;

const OWN_PROBLEMS: Partial<Record<string, FieldProblem>> = {
  body: "body",
  email: "email",
  ends_at: "ends_at",
  "other.body": "body",
  starts_at: "starts_at",
  url: "url",
};

function valueAt(input: ContentInput, path: string): unknown {
  let node: unknown = input;
  for (const part of path.split(".")) {
    node = (node as Record<string, unknown> | undefined)?.[part];
  }
  return node;
}

const isHalfSet = (date: string, time: string): boolean =>
  Boolean(date) !== Boolean(time);

/** What stops the form from saving, by field; empty when it can be sent. */
export function contentProblems(form: ContentForm): FieldProblems {
  const input = toContentInput(form);
  const problems: FieldProblems = {};
  const parsed = contentInputSchema.safeParse(input);
  for (const issue of parsed.success ? [] : parsed.error.issues) {
    const path = issue.path.join(".");
    if (problems[path]) {
      continue;
    }
    const value = valueAt(input, path);
    const empty = typeof value !== "string" || value.trim() === "";
    problems[path] = OWN_PROBLEMS[path] ?? (empty ? "required" : "tooLong");
  }
  if (form.kind === "programme") {
    if (isHalfSet(form.startDate, form.startTime)) {
      problems.starts_at = "starts_at";
    }
    if (isHalfSet(form.endDate, form.endTime)) {
      problems.ends_at = "ends_at";
    }
  }
  return problems;
}
