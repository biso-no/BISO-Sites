import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ get: vi.fn() }));
const getRow = vi.hoisted(() => vi.fn());
const loadMyView = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  createAuthenticatedClient: vi.fn(async () => ({ account })),
}));
vi.mock("@repo/api/server", () => ({
  createAdminClient: vi.fn(async () => ({ db: { getRow } })),
}));
vi.mock("@repo/shared/big-events/view/load", () => ({ loadMyView }));

import { GET } from "./route";

function call(query = "", authorization = "Bearer jwt", slug = "wg-2027") {
  const headers = new Headers();
  if (authorization) {
    headers.set("authorization", authorization);
  }
  const req = new Request(
    `https://api.biso.no/api/big-events/${slug}${query}`,
    {
      headers,
    }
  ) as never;
  return GET(req, { params: Promise.resolve({ slug }) });
}

const VIEW = { event: { name: "Winter Games", slug: "wg-2027" } };

describe("GET /api/big-events/[slug]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    account.get.mockResolvedValue({ $id: "user-1" });
    getRow.mockResolvedValue({ $id: "user-1", locale: "en" });
    loadMyView.mockResolvedValue({ status: "ok", view: VIEW });
  });

  it("requires a token", async () => {
    const response = await call("", "");

    expect(response.status).toBe(401);
    expect(loadMyView).not.toHaveBeenCalled();
  });

  it("returns my view in the asked language", async () => {
    const response = await call("?locale=no");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ view: VIEW });
    expect(loadMyView).toHaveBeenCalledWith(
      expect.objectContaining({
        locale: "no",
        slug: "wg-2027",
        userId: "user-1",
      })
    );
    expect(getRow).not.toHaveBeenCalled();
  });

  it("falls back to the profile language", async () => {
    getRow.mockResolvedValue({ $id: "user-1", locale: "no" });

    await call();

    expect(loadMyView).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "no" })
    );
  });

  it("not on the list answers 403", async () => {
    loadMyView.mockResolvedValue({
      eventName: "Winter Games",
      status: "not_participant",
    });

    const response = await call();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "not_participant" });
  });

  it.each([
    { status: "not_found" },
    { eventName: "Winter Games", status: "over" },
  ])("a draft, unknown or finished event ($status) answers 404", async (result) => {
    loadMyView.mockResolvedValue(result);

    const response = await call();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });
});
