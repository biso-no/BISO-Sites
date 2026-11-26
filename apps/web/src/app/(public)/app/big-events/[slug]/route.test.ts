import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GET } from "./route";

function visit(url: string, slug: string) {
  return GET(new Request(url), { params: Promise.resolve({ slug }) });
}

describe("the app link path redirects to the trip page", () => {
  it("sends a browser on to /big-events/<slug>", async () => {
    const response = await visit(
      "https://biso.no/app/big-events/winter-games-2027",
      "winter-games-2027"
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://biso.no/big-events/winter-games-2027"
    );
  });

  it("stays on the origin it was opened on", async () => {
    const response = await visit(
      "http://localhost:3000/app/big-events/winter-games-2027",
      "winter-games-2027"
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/big-events/winter-games-2027"
    );
  });

  it("keeps an odd slug inside the trip path", async () => {
    const response = await visit(
      "https://biso.no/app/big-events/x",
      "//evil.example"
    );
    expect(response.headers.get("location")).toBe(
      "https://biso.no/big-events/%2F%2Fevil.example"
    );
  });

  it("is a route handler, so the redirect is a real one", () => {
    // A page calling redirect() under cacheComponents flushes a 200 shell
    // first (see varsling/route.ts); a page file here would also shadow this.
    expect(existsSync(join(import.meta.dirname, "page.tsx"))).toBe(false);
  });
});
