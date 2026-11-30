import { describe, expect, mock, test } from "bun:test";
import { loadMessages } from "@repo/i18n/messages";

mock.module("server-only", () => ({}));

const { AUTO_CHECKLIST } = await import(
  "@repo/shared/big-events/view/assemble"
);

type Locale = "no" | "en";

interface ContentCopy {
  auto: {
    membership: string;
    membershipHelp: string;
    ticket: string;
    ticketHelp: string;
  };
  preview: { noGoingHome: string };
}

async function contentCopy(locale: Locale): Promise<ContentCopy> {
  const messages = (await loadMessages(locale)) as unknown as {
    adminPortal: { bigEvents: { content: ContentCopy } };
  };
  return messages.adminPortal.bigEvents.content;
}

describe("the Content tab's words", () => {
  test.each([
    "no",
    "en",
  ] as const)("the switches name the automatic items as students see them (%s)", async (locale) => {
    const { auto } = await contentCopy(locale);
    expect(auto.ticket).toBe(AUTO_CHECKLIST.ticket[locale]);
    expect(auto.membership).toBe(AUTO_CHECKLIST.membership[locale]);
  });

  test("the ticket item ticks once the ticket is on the BI account, no app needed", async () => {
    expect((await contentCopy("en")).auto).toMatchObject({
      membershipHelp:
        "Ticks automatically when the student has a valid BISO membership.",
      ticketHelp:
        "Ticks automatically when the student has connected their ticket to their BI account. They don't need the app for it.",
    });
    expect((await contentCopy("no")).auto).toMatchObject({
      membershipHelp:
        "Krysses av automatisk når studenten har gyldig BISO-medlemskap.",
      ticketHelp:
        "Krysses av automatisk når studenten har koblet billetten til BI-kontoen sin. Appen trengs ikke for det.",
    });
  });

  test("the Going home hint names all it needs", async () => {
    expect((await contentCopy("en")).preview.noGoingHome).toBe(
      "“Going home” needs published bus lists, Travel (buses) turned on and a bus home with a departure time. When you preview a person, they also need their own seat on a bus home."
    );
    expect((await contentCopy("no")).preview.noGoingHome).toBe(
      "«Hjemreise» trenger publiserte busslister, at Reise (busser) er slått på, og en buss hjem med avreisetid. Når du forhåndsviser en person, må personen også ha sin egen plass på en buss hjem."
    );
  });
});
