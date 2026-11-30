import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ get: vi.fn() }));
const getRow = vi.hoisted(() => vi.fn());
const checkinAccessFor = vi.hoisted(() => vi.fn());
const listAll = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  createAuthenticatedClient: vi.fn(async () => ({ account })),
}));
vi.mock("@repo/api/server", () => ({
  createAdminClient: vi.fn(async () => ({ db: { getRow } })),
}));
vi.mock("@repo/shared/big-events/messages/load", () => ({ listAll }));
vi.mock("@repo/shared/big-events/checkin/access", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/shared/big-events/checkin/access")
  >()),
  checkinAccessFor,
}));

import { GET } from "./route";

function call(authorization = "Bearer jwt") {
  const headers = new Headers();
  if (authorization) {
    headers.set("authorization", authorization);
  }
  return GET(
    new Request("https://api.biso.no/api/big-events/checkin", {
      headers,
    }) as never
  );
}

const bus = (id: string, name: string) => ({
  $id: id,
  campus_id: "oslo",
  home_departs_at: "2027-01-27T12:00:00.000Z",
  name,
  out_departs_at: "2027-01-24T07:00:00.000Z",
});

describe("GET /api/big-events/checkin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    account.get.mockResolvedValue({ $id: "user-1" });
    getRow.mockResolvedValue({ $id: "user-1", locale: "en" });
  });

  it("requires a token", async () => {
    const response = await call("");

    expect(response.status).toBe(401);
    expect(checkinAccessFor).not.toHaveBeenCalled();
  });

  it("lists only the buses I may scan", async () => {
    checkinAccessFor.mockResolvedValue([
      { bigEventId: "e1", busIds: ["b2"], name: "Winter Games", slug: "wg" },
    ]);
    listAll.mockResolvedValue([bus("b1", "Bus 1"), bus("b2", "Bus 2")]);

    const response = await call();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      events: [
        {
          buses: [
            {
              campusId: "oslo",
              homeDepartsAt: "2027-01-27T12:00:00.000Z",
              id: "b2",
              name: "Bus 2",
              outDepartsAt: "2027-01-24T07:00:00.000Z",
            },
          ],
          legs: ["out", "home"],
          name: "Winter Games",
          slug: "wg",
        },
      ],
    });
  });

  it("orders the buses by number, Bus 2 before Bus 10", async () => {
    checkinAccessFor.mockResolvedValue([
      { bigEventId: "e1", busIds: "all", name: "Winter Games", slug: "wg" },
    ]);
    listAll.mockResolvedValue([
      bus("b10", "Bus 10"),
      bus("b2", "Bus 2"),
      bus("b1", "Bus 1"),
    ]);

    const response = await call();
    const body = (await response.json()) as {
      events: { buses: { name: string }[] }[];
    };

    expect(body.events[0]?.buses.map((row) => row.name)).toEqual([
      "Bus 1",
      "Bus 2",
      "Bus 10",
    ]);
  });

  it("answers 403 when I have no access", async () => {
    checkinAccessFor.mockResolvedValue([]);

    const response = await call();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "no_access" });
  });
});
