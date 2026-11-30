import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ get: vi.fn() }));
const listRows = vi.hoisted(() => vi.fn());
const getRow = vi.hoisted(() => vi.fn());
const checkinAccessFor = vi.hoisted(() => vi.fn());
const tick = vi.hoisted(() => vi.fn());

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
vi.mock("@repo/shared/big-events/checkin/tick", () => ({ tick }));

import { POST } from "./route";

function call(body: unknown, authorization = "Bearer jwt") {
  const headers = new Headers({ "content-type": "application/json" });
  if (authorization) {
    headers.set("authorization", authorization);
  }
  return POST(
    new Request("https://api.biso.no/api/big-events/checkin/wg/tick", {
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers,
      method: "POST",
    }) as never,
    { params: Promise.resolve({ slug: "wg" }) }
  );
}

const GOOD = { busId: "b1", leg: "out", participantId: "p1" };
const RESULT = { onBoard: 1, person: { participantId: "p1" }, total: 2 };

describe("POST /api/big-events/checkin/[slug]/tick", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    account.get.mockResolvedValue({ $id: "user-1" });
    getRow.mockResolvedValue({ $id: "user-1", locale: "en" });
    listRows.mockResolvedValue({ rows: [{ $id: "e1", status: "published" }] });
    checkinAccessFor.mockResolvedValue([
      { bigEventId: "e1", busIds: ["b1"], name: "WG", slug: "wg" },
    ]);
    tick.mockResolvedValue(RESULT);
  });

  it("requires a token", async () => {
    expect((await call(GOOD, "")).status).toBe(401);
  });

  it("tick and undo", async () => {
    const ticked = await call(GOOD);
    const undone = await call({ ...GOOD, undo: true });

    expect(ticked.status).toBe(200);
    expect(await ticked.json()).toEqual(RESULT);
    expect(undone.status).toBe(200);
    expect(tick).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ byUserId: "user-1", undo: false })
    );
    expect(tick).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ undo: true })
    );
  });

  it("someone not on the bus is 400 not_on_bus", async () => {
    tick.mockResolvedValue({ error: "not_on_bus" });

    const response = await call(GOOD);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "not_on_bus" });
  });

  it("refuses a bus the caller can't scan", async () => {
    const response = await call({ ...GOOD, busId: "b9" });

    expect(response.status).toBe(403);
    expect(tick).not.toHaveBeenCalled();
  });

  it("bad bodies are 400", async () => {
    for (const body of [
      "nope",
      {},
      { ...GOOD, leg: "x" },
      { ...GOOD, participantId: "" },
      { ...GOOD, undo: "yes" },
    ]) {
      expect((await call(body)).status).toBe(400);
    }
  });

  it("rate limits ticks", async () => {
    account.get.mockResolvedValue({ $id: "busy-ticker" });
    let last = 0;
    for (let i = 0; i < 61; i++) {
      last = (await call(GOOD)).status;
    }

    expect(last).toBe(429);
  });
});
