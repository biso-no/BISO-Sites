import { describe, expect, it } from "vitest";
import { buildMessageEmail } from "./email";

const base = {
  bodyEn: "Line one\nstill one\n\nSecond {first name}",
  bodyNo: "Linje en\n\nAndre {fornavn}",
  eventNameEn: "Winter Games EN",
  eventNameNo: "Vinterlekene",
  locale: null,
  names: null,
  titleEn: "Hello",
  titleNo: "Hei",
  travel: true,
  tripUrl: "https://biso.no/big-events/wg-2027",
  vars: { en: { first_name: "Kari" }, no: { first_name: "Kari" } },
} as const;

describe("buildMessageEmail", () => {
  it("splits paragraphs on blank lines and keeps single line breaks", () => {
    const { html } = buildMessageEmail(base);
    expect(html).toContain("Line one<br>still one</p>");
    expect(html).toContain("Second Kari</p>");
  });

  it("gives the title as one language's subject for a linked person", () => {
    expect(buildMessageEmail({ ...base, locale: "en" }).subject).toBe("Hello");
  });

  it("names the people at the top of each language", () => {
    const { text } = buildMessageEmail({ ...base, names: ["A B", "C D"] });
    expect(text).toContain("Til: A B, C D");
    expect(text).toContain("For: A B, C D");
  });

  it("falls back to the Norwegian event name in the English footer", () => {
    const { text } = buildMessageEmail({
      ...base,
      eventNameEn: null,
      locale: "en",
    });
    expect(text).toContain("on Vinterlekene in BISO.");
  });

  it("message emails link to the trip page in each language", () => {
    const both = buildMessageEmail(base);
    expect(both.html).toContain('href="https://biso.no/big-events/wg-2027"');
    expect(both.text).toContain(
      "Se turen din: https://biso.no/big-events/wg-2027"
    );
    expect(both.text).toContain(
      "See your trip: https://biso.no/big-events/wg-2027"
    );
    const one = buildMessageEmail({ ...base, locale: "en" });
    expect(one.text).toContain("See your trip:");
    expect(one.text).not.toContain("Se turen din");
  });

  it("a big event without travel links to the event page (ruling R25)", () => {
    const { html, text } = buildMessageEmail({ ...base, travel: false });
    expect(html).toContain('href="https://biso.no/big-events/wg-2027"');
    expect(text).toContain(
      "Se arrangementssiden: https://biso.no/big-events/wg-2027"
    );
    expect(text).toContain(
      "See the event page: https://biso.no/big-events/wg-2027"
    );
    expect(text).not.toContain("Se turen din");
    expect(text).not.toContain("See your trip");
  });
});
