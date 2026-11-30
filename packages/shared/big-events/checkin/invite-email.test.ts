import { describe, expect, it } from "vitest";
import {
  buildCheckinInviteEmail,
  type CheckinInviteEmailInput,
} from "./invite-email";

const input = (
  overrides: Partial<CheckinInviteEmailInput> = {}
): CheckinInviteEmailInput => ({
  androidUrl: null,
  busNames: null,
  email: "helper@mail.example",
  eventNameEn: "Winter Games 2027",
  eventNameNo: "Vinterlekene 2027",
  expiresAt: new Date("2027-01-28T17:00:00.000Z"),
  inviterName: "Kari Leder",
  iosUrl: "https://apps.apple.com/app/biso/id1",
  ...overrides,
});

describe("buildCheckinInviteEmail", () => {
  it("says where to check people in, Norwegian first, then English", () => {
    const email = buildCheckinInviteEmail(input());
    const no =
      "Du kan sjekke inn folk på bussene til Vinterlekene 2027 i BISO-appen: Skanner → Innsjekk på buss.";
    const en =
      "You can check people in on the buses for Winter Games 2027 in the BISO app: Scanner → Bus check-in.";
    expect(email.text).toContain(no);
    expect(email.text).toContain(en);
    expect(email.text.indexOf(no)).toBeLessThan(email.text.indexOf(en));
    expect(email.html).toContain("Skanner → Innsjekk på buss.");
    expect(email.subject).toBe(
      "Innsjekk på buss: Vinterlekene 2027 · Bus check-in: Winter Games 2027"
    );
  });

  it("names the account to sign in with, who gave access and until when", () => {
    const { text } = buildCheckinInviteEmail(input());
    expect(text).toContain("helper@mail.example");
    expect(text).toContain("Kari Leder");
    expect(text).toContain("28. januar 2027");
    expect(text).toContain("28 January 2027");
  });

  it("lists the buses when the access is limited to some", () => {
    expect(buildCheckinInviteEmail(input()).text).not.toContain("Buss 2");
    const { text } = buildCheckinInviteEmail(
      input({ busNames: ["Buss 2", "Buss 4"] })
    );
    expect(text).toContain("Bussene dine: Buss 2, Buss 4.");
    expect(text).toContain("Your buses: Buss 2, Buss 4.");
  });

  it("links the app stores, or says what to search for", () => {
    const { text } = buildCheckinInviteEmail(
      input({ androidUrl: "javascript:alert(1)" })
    );
    expect(text).toContain("App Store: https://apps.apple.com/app/biso/id1");
    expect(text).toContain('Søk etter "BISO" i Google Play.');
    expect(text).toContain('Search for "BISO" in Google Play.');
    expect(text).not.toContain("javascript:");
  });

  it("escapes names in the HTML and falls back to the Norwegian name", () => {
    const { html, subject } = buildCheckinInviteEmail(
      input({ eventNameEn: null, inviterName: "<b>Ola</b>" })
    );
    expect(html).toContain("&lt;b&gt;Ola&lt;/b&gt;");
    expect(html).not.toContain("<b>Ola</b>");
    expect(subject).toContain("Bus check-in: Vinterlekene 2027");
  });
});
