/**
 * The invite for a check-in helper (plan K2): someone an organizer gave bus
 * check-in access by email, as member-pass scanners are invited. Norwegian
 * first, English below, in the big-events layout. The email carries no link
 * or token that grants access: access follows the signed-in account. Pure:
 * no env reads, no I/O.
 */

import { type EmailSection, renderEmail } from "../email-layout";

export interface CheckinInviteEmailInput {
  /** Google Play link; a value that is not http(s) becomes a search hint. */
  androidUrl: string | null;
  /** The buses the access is for; null for every bus of the big event. */
  busNames: string[] | null;
  /** The invited address, the one they must sign in with. */
  email: string;
  eventNameEn: string | null;
  eventNameNo: string;
  /** When the access runs out. */
  expiresAt: Date;
  inviterName: string;
  /** App Store link; a value that is not http(s) becomes a search hint. */
  iosUrl: string | null;
}

export interface CheckinInviteEmail {
  html: string;
  subject: string;
  text: string;
}

interface Copy {
  appHelp: string;
  buses: (names: string) => string;
  footer: string;
  givenBy: (inviter: string, until: string) => string;
  intro: (eventName: string) => string;
  locale: string;
  searchStore: (store: string) => string;
  signIn: (email: string) => string;
}

const NORWEGIAN: Copy = {
  appHelp: "Har du ikke appen?",
  buses: (names) => `Bussene dine: ${names}.`,
  footer:
    "Tilgangen kan trekkes tilbake når som helst. Du ser bare navn, telefonnummer og innsjekk for folk på bussene dine.",
  givenBy: (inviter, until) =>
    `${inviter} har gitt deg tilgangen. Den varer til ${until}.`,
  intro: (eventName) =>
    `Du kan sjekke inn folk på bussene til ${eventName} i BISO-appen: Skanner → Innsjekk på buss.`,
  locale: "nb-NO",
  searchStore: (store) => `Søk etter "BISO" i ${store}.`,
  signIn: (email) =>
    `Logg inn i BISO-appen med akkurat denne e-postadressen: ${email} (du får en kode på e-post).`,
};

const ENGLISH: Copy = {
  appHelp: "Don't have the app?",
  buses: (names) => `Your buses: ${names}.`,
  footer:
    "Access can be revoked at any time. You only see the names, phone numbers and check-in status of the people on your buses.",
  givenBy: (inviter, until) =>
    `${inviter} gave you this access. It lasts until ${until}.`,
  intro: (eventName) =>
    `You can check people in on the buses for ${eventName} in the BISO app: Scanner → Bus check-in.`,
  locale: "en-GB",
  searchStore: (store) => `Search for "BISO" in ${store}.`,
  signIn: (email) =>
    `Sign in to the BISO app with this exact email address: ${email} (a code is sent to you by email).`,
};

const TIME_ZONE = "Europe/Oslo";
const HTTP_URL_RE = /^https?:\/\//i;

function safeUrl(url: string | null): string | null {
  const trimmed = url?.trim();
  return trimmed && HTTP_URL_RE.test(trimmed) ? trimmed : null;
}

function formatDate(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: TIME_ZONE,
  }).format(date);
}

function section(
  copy: Copy,
  lang: "no" | "en",
  eventName: string,
  input: CheckinInviteEmailInput
): EmailSection {
  const store = (name: string, url: string | null) =>
    `${name}: ${safeUrl(url) ?? copy.searchStore(name)}`;
  const paragraphs = [copy.intro(eventName)];
  if (input.busNames && input.busNames.length > 0) {
    paragraphs.push(copy.buses(input.busNames.join(", ")));
  }
  paragraphs.push(
    copy.givenBy(input.inviterName, formatDate(input.expiresAt, copy.locale)),
    copy.signIn(input.email),
    [
      copy.appHelp,
      store("App Store", input.iosUrl),
      store("Google Play", input.androidUrl),
    ].join("\n")
  );
  return { heading: eventName, lang, paragraphs };
}

export function buildCheckinInviteEmail(
  input: CheckinInviteEmailInput
): CheckinInviteEmail {
  const nameNo = input.eventNameNo.trim();
  const nameEn = input.eventNameEn?.trim() || nameNo;
  const { html, text } = renderEmail({
    footer: [NORWEGIAN.footer, ENGLISH.footer].join("\n"),
    preheader: NORWEGIAN.intro(nameNo),
    sections: [
      section(NORWEGIAN, "no", nameNo, input),
      section(ENGLISH, "en", nameEn, input),
    ],
  });
  return {
    html,
    subject: `Innsjekk på buss: ${nameNo} · Bus check-in: ${nameEn}`,
    text,
  };
}
