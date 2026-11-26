import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ get: vi.fn() }));
const getRow = vi.hoisted(() => vi.fn());
const listMyBigEvents = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  createAuthenticatedClient: vi.fn(async () => ({ account })),
}));
vi.mock("@repo/api/server", () => ({
  createAdminClient: vi.fn(async () => ({ db: { getRow } })),
}));
vi.mock("@repo/shared/big-events/view/load", () => ({ listMyBigEvents }));

import { GET } from "./route";

function request(query = "", authorization = "Bearer jwt") {
  const headers = new Headers();
  if (authorization) {
    headers.set("authorization", authorization);
  }
  return new Request(`https://api.biso.no/api/big-events${query}`, {
    headers,
  }) as never;
}

const EVENT = {
  daysToGo: 3,
  endsAt: "2027-01-27T12:00:00.000Z",
  name: "Winter Games",
  phase: "countdown",
  slug: "wg-2027",
  startsAt: "2027-01-24T12:00:00.000Z",
};

describe("GET /api/big-events", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    account.get.mockResolvedValue({ $id: "user-1" });
    getRow.mockResolvedValue({ $id: "user-1", locale: "en" });
    listMyBigEvents.mockResolvedValue([EVENT]);
  });

  it("requires a token", async () => {
    const response = await GET(request("", ""));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(listMyBigEvents).not.toHaveBeenCalled();
  });

  it("lists my visible big events", async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ events: [EVENT] });
    expect(listMyBigEvents).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "en", userId: "user-1" })
    );
  });

  it("uses the profile language when none is asked for", async () => {
    getRow.mockResolvedValue({ $id: "user-1", locale: "no" });

    await GET(request());

    expect(listMyBigEvents).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "no" })
    );
  });

  it("answers English when there is no profile row", async () => {
    getRow.mockRejectedValue(Object.assign(new Error("none"), { code: 404 }));

    await GET(request());

    expect(listMyBigEvents).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "en" })
    );
  });
});
