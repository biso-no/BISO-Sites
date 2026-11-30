import { describe, expect, it } from "vitest";
import { isPhoneUserAgent, openInAppLink, tripPath } from "./app-link";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD =
  "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("phone user agents", () => {
  it.each([IPHONE, IPAD, ANDROID])("%s is a phone", (agent) => {
    expect(isPhoneUserAgent(agent)).toBe(true);
  });

  it.each([MAC, WINDOWS, "", null, undefined])("%s is not", (agent) => {
    expect(isPhoneUserAgent(agent)).toBe(false);
  });
});

describe("open in the app only with the switch on a phone", () => {
  const slug = "winter-games-2027";

  it("opens the app's own scheme on a phone with the switch on", () => {
    // Ruling R14: the push deep link. A Universal Link to biso.no from a
    // biso.no page stays in Safari.
    expect(openInAppLink({ enabled: true, slug, userAgent: IPHONE })).toBe(
      "biso://big-event?slug=winter-games-2027"
    );
    expect(openInAppLink({ enabled: true, slug, userAgent: ANDROID })).toBe(
      "biso://big-event?slug=winter-games-2027"
    );
  });

  it("encodes the slug as the pushes do", () => {
    expect(openInAppLink({ enabled: true, slug: "a&b", userAgent: IPAD })).toBe(
      "biso://big-event?slug=a%26b"
    );
  });

  it("offers nothing with the switch off", () => {
    expect(openInAppLink({ enabled: false, slug, userAgent: IPHONE })).toBe(
      null
    );
  });

  it("offers nothing on a computer", () => {
    expect(openInAppLink({ enabled: true, slug, userAgent: MAC })).toBe(null);
    expect(openInAppLink({ enabled: true, slug, userAgent: null })).toBe(null);
  });
});

describe("trip paths", () => {
  it("puts the slug in the path, encoded", () => {
    expect(tripPath("winter-games-2027")).toBe("/big-events/winter-games-2027");
    expect(tripPath("a/b?c")).toBe("/big-events/a%2Fb%3Fc");
  });
});
