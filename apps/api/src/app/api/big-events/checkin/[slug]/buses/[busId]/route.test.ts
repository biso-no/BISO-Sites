import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ get: vi.fn() }));
const listRows = vi.hoisted(() => vi.fn());
const getRow = vi.hoisted(() => vi.fn());
const checkinAccessFor = vi.hoisted(() => vi.fn());
const busList = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  createAuthenticatedClient: vi.fn(async () => ({ account })),
}));
vi.mock("@repo/api/server", () => ({
  createAdminClient: vi.fn(async () => ({ db: { getRow, listRows } })),
}));
vi.mock("@repo/shared/big-events/checkin/access", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/shared/big-events/checkin/access")
  >()),
  checkinAccessFor,
}));
vi.mock("@repo/shared/big-events/checkin/bus-list", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/shared/big-events/checkin/bus-list")
  >()),
  busList,
}));

import { BusNotFoundError } from "@repo/shared/big-events/checkin/bus-list";
import { GET } from "./route";

function call(query = "?leg=out", authorization = "Bearer jwt", busId = "b1") {
  const headers = new Headers();
  if (authorization) {
    headers.set("authorization", authorization);
  }
  return GET(
    new Request(
      `https://api.biso.no/api/big-events/checkin/wg/buses/${busId}${query}`,
      { headers }
    ) as never,
    { params: Promise.resolve({ busId, slug: "wg" }) }
  );
}

const LIST = { bus: { id: "b1" }, onBoard: 1, people: [], total: 2 };

describe("GET /api/big-events/checkin/[slug]/buses/[busId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    account.get.mockResolvedValue({ $id: "user-1" });
    getRow.mockResolvedValue({ $id: "user-1", locale: "en" });
    listRows.mockResolvedValue({ rows: [{ $id: "e1", status: "published" }] });
    checkinAccessFor.mockResolvedValue([
      { bigEventId: "e1", busIds: ["b1"], name: "WG", slug: "wg" },
    ]);
    busList.mockResolvedValue(LIST);
  });

  it("requires a token", async () => {
    const response = await call("?leg=out", "");

    expect(response.status).toBe(401);
  });

  it("returns the list for a bus I may scan", async () => {
    const response = await call("?leg=home");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(LIST);
    expect(busList).toHaveBeenCalledWith(
      expect.objectContaining({ busId: "b1", leg: "home" })
    );
  });

  it("refuses a bus the caller can't scan", async () => {
    const response = await call("?leg=out", "Bearer jwt", "b9");

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "no_access" });
    expect(busList).not.toHaveBeenCalled();
  });

  it("bad or missing leg is 400", async () => {
    expect((await call("")).status).toBe(400);
    expect((await call("?leg=up")).status).toBe(400);
  });

  it("a draft event is 404", async () => {
    listRows.mockResolvedValue({ rows: [{ $id: "e1", status: "draft" }] });

    expect((await call()).status).toBe(404);
  });

  it("a bus of another event is 404", async () => {
    busList.mockRejectedValue(new BusNotFoundError());

    expect((await call()).status).toBe(404);
  });
});
