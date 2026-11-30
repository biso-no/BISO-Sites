import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ get: vi.fn() }));
const listRows = vi.hoisted(() => vi.fn());
const getRow = vi.hoisted(() => vi.fn());
const checkinAccessFor = vi.hoisted(() => vi.fn());
const scanForBus = vi.hoisted(() => vi.fn());
const readMemberPassSecret = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  createAuthenticatedClient: vi.fn(async () => ({ account })),
}));
vi.mock("@repo/api/server", () => ({
  createAdminClient: vi.fn(async () => ({ db: { getRow, listRows } })),
}));
vi.mock("@repo/shared/utils/member-pass", () => ({ readMemberPassSecret }));
vi.mock("@repo/shared/big-events/checkin/access", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/shared/big-events/checkin/access")
  >()),
  checkinAccessFor,
}));
vi.mock("@repo/shared/big-events/checkin/scan", () => ({ scanForBus }));

import { POST } from "./route";

function call(body: unknown, authorization = "Bearer jwt") {
  const headers = new Headers({ "content-type": "application/json" });
  if (authorization) {
    headers.set("authorization", authorization);
  }
  return POST(
    new Request("https://api.biso.no/api/big-events/checkin/wg/scan", {
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers,
      method: "POST",
    }) as never,
    { params: Promise.resolve({ slug: "wg" }) }
  );
}

const GOOD = { busId: "b1", code: "PASS", leg: "out" };
const ANSWER = { name: "Kari Nordmann", onBoard: 1, result: "ok", total: 2 };

describe("POST /api/big-events/checkin/[slug]/scan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    account.get.mockResolvedValue({ $id: "user-1" });
    getRow.mockResolvedValue({ $id: "user-1", locale: "en" });
    listRows.mockResolvedValue({ rows: [{ $id: "e1", status: "published" }] });
    checkinAccessFor.mockResolvedValue([
      { bigEventId: "e1", busIds: "all", name: "WG", slug: "wg" },
    ]);
    readMemberPassSecret.mockReturnValue("secret");
    scanForBus.mockResolvedValue(ANSWER);
  });

  it("requires a token", async () => {
    expect((await call(GOOD, "")).status).toBe(401);
  });

  it("scan returns the answer and counts", async () => {
    const response = await call(GOOD);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(ANSWER);
    expect(scanForBus).toHaveBeenCalledWith(
      expect.objectContaining({
        busId: "b1",
        byUserId: "user-1",
        code: "PASS",
        leg: "out",
        secret: "secret",
      })
    );
  });

  it("refuses a bus the caller can't scan", async () => {
    checkinAccessFor.mockResolvedValue([
      { bigEventId: "e1", busIds: ["b2"], name: "WG", slug: "wg" },
    ]);

    const response = await call(GOOD);

    expect(response.status).toBe(403);
    expect(scanForBus).not.toHaveBeenCalled();
  });

  it("answers 503 without the secret", async () => {
    readMemberPassSecret.mockReturnValue(undefined);

    expect((await call(GOOD)).status).toBe(503);
  });

  it("bad bodies are 400", async () => {
    for (const body of [
      "not json",
      {},
      { ...GOOD, leg: "up" },
      { ...GOOD, code: "  " },
      { ...GOOD, code: "x".repeat(257) },
      { ...GOOD, busId: 3 },
    ]) {
      expect((await call(body)).status).toBe(400);
    }
    expect(scanForBus).not.toHaveBeenCalled();
  });

  it("rate limits scans", async () => {
    account.get.mockResolvedValue({ $id: "busy-user" });
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      statuses.push((await call(GOOD)).status);
    }

    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
  });
});
