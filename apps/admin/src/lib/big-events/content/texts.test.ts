import { describe, expect, mock, test } from "bun:test";
import type { BigEventContentRow } from "@repo/shared/big-events/types";
import { type ContentSaveInput, contentSaveSchema } from "./schema";

mock.module("server-only", () => ({}));

const { machineTexts, planContentSave } = await import("./texts");

function stored(fields: Partial<BigEventContentRow>): BigEventContentRow {
  return {
    $id: "c1",
    auto_lang: null,
    big_event_id: "b1",
    kind: "programme",
    note_en: null,
    note_no: null,
    place_en: null,
    place_no: null,
    starts_at: "2027-01-24T18:00:00.000+00:00",
    title_en: null,
    title_no: null,
    ...fields,
  } as BigEventContentRow;
}

function plan(input: ContentSaveInput, row: BigEventContentRow | null) {
  return planContentSave(contentSaveSchema.parse(input), row);
}

const dinner = {
  id: "c1",
  kind: "programme",
  lang: "no",
  note: "",
  place: "Hotellet",
  starts_at: "2027-01-24T18:00:00.000Z",
  title: "Middag",
} as const;

const machineFilled = stored({
  auto_lang: "en",
  place_en: "The hotel",
  place_no: "Hotellet",
  title_en: "Dinner",
  title_no: "Middag",
});

describe("planContentSave", () => {
  test("an unchanged text isn't translated again", () => {
    const result = plan(
      { ...dinner, starts_at: "2027-01-24T19:00:00.000Z" },
      machineFilled
    );
    expect(result?.fill).toBeNull();
    expect(result?.columns).toMatchObject({
      starts_at: "2027-01-24T19:00:00.000Z",
    });
    expect(result?.columns).not.toHaveProperty("title_en");
    // The mark is left as stored: a fill may land between read and write.
    expect(result?.columns).not.toHaveProperty("auto_lang");
  });

  test("auto_lang is written only on create or when it changes", () => {
    // Read before a background fill marked English as machine-written.
    const unmarked = plan(
      { ...dinner, starts_at: "2027-01-24T19:00:00.000Z" },
      stored({ place_no: "Hotellet", title_no: "Middag" })
    );
    expect(unmarked?.columns).not.toHaveProperty("auto_lang");

    // A hand edit of the machine language clears it.
    const cleared = plan(
      { ...dinner, lang: "en", place: "The hotel", title: "Supper" },
      machineFilled
    );
    expect(cleared?.columns).toMatchObject({
      auto_lang: null,
      title_en: "Supper",
    });
  });

  test("the other language sent unchanged is no hand edit", () => {
    const result = plan(
      {
        ...dinner,
        other: { note: "", place: "The hotel", title: "Dinner" },
        title: "Middag i salen",
      },
      machineFilled
    );
    expect(result?.columns).not.toHaveProperty("auto_lang");
    expect(result?.fill).toMatchObject({
      from: "no",
      source: { note: "", place: "Hotellet", title: "Middag i salen" },
      target: { note: "", place: "The hotel", title: "Dinner" },
      to: "en",
    });
  });

  test("an edit of the original in the other box refills the machine language", () => {
    // An English admin edits a Norwegian item whose English the machine wrote.
    const result = plan(
      {
        ...dinner,
        lang: "en",
        other: { note: "", place: "Hotellet", title: "Middag i salen" },
        place: "The hotel",
        title: "Dinner",
      },
      machineFilled
    );
    expect(result?.columns).toMatchObject({ title_no: "Middag i salen" });
    expect(result?.columns).not.toHaveProperty("auto_lang");
    expect(result?.fill).toMatchObject({ from: "no", to: "en" });
  });

  test("a save in the machine language with the same text keeps the mark", () => {
    const result = plan(
      { ...dinner, lang: "en", place: "The hotel", title: "Dinner" },
      machineFilled
    );
    expect(result?.columns).not.toHaveProperty("auto_lang");
    expect(result?.fill).toBeNull();
  });

  test("an empty other language is filled even when nothing changed", () => {
    // An earlier translation failed: the next save tries again.
    const result = plan(
      dinner,
      stored({ place_no: "Hotellet", title_no: "Middag" })
    );
    expect(result?.fill).toMatchObject({ from: "no", to: "en" });
  });

  test("the organizer's own empty language is filled from the other", () => {
    const result = plan(
      { kind: "link", lang: "no", title: "", url: "https://biso.no" },
      stored({ kind: "link", title_en: "Tickets", url: "https://biso.no" })
    );
    expect(result?.fill).toMatchObject({
      from: "en",
      source: { title: "Tickets" },
      to: "no",
    });
  });

  test("info html in the other box is sanitized too", () => {
    const result = plan(
      {
        body: "<p>Hei</p>",
        kind: "info",
        lang: "no",
        other: {
          body: '<p onclick="x()">Hi</p><script>x()</script>',
          title: "Info",
        },
        title: "Info",
      },
      null
    );
    expect(result?.columns).toMatchObject({
      body_en: "<p>Hi</p>",
      body_no: "<p>Hei</p>",
    });
    expect(result?.fill).toBeNull();
  });

  test("an info body the editor only re-wrote is no hand edit", () => {
    // The machine's HTML, as the editor gives it back unchanged.
    const result = plan(
      {
        body: "<p>Hi there</p><p>More</p>",
        id: "c1",
        kind: "info",
        lang: "en",
        title: "Info",
      },
      stored({
        auto_lang: "en",
        body_en: "<p>Hi <strong>there</strong></p>\n<p>More</p>",
        body_no: "<p>Hei der</p><p>Mer</p>",
        kind: "info",
        title_en: "Info",
        title_no: "Info",
      })
    );
    expect(result?.columns).not.toHaveProperty("auto_lang");
    expect(result?.columns).not.toHaveProperty("body_en");
    expect(result?.fill).toBeNull();
  });

  test("a new item writes both languages, the empty one as nothing", () => {
    const result = plan(
      { kind: "checklist", lang: "en", title: "Passport" },
      null
    );
    expect(result?.columns).toEqual({
      auto_lang: null,
      title_en: "Passport",
      title_no: null,
    });
  });
});

describe("machineTexts", () => {
  test("model output is cut to the column and its html sanitized", () => {
    const texts = machineTexts(
      { body: '<p>Hi</p><img src="x" onerror="y()">', title: "x".repeat(400) },
      ["title", "body"]
    );
    expect(texts.title).toHaveLength(300);
    expect(texts.body).toBe("<p>Hi</p>");
  });
});
