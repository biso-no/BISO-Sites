import { beforeEach, describe, expect, it, vi } from "vitest";
import { tripView } from "@/test/big-event-view";

const getLoggedInUser = vi.hoisted(() => vi.fn());
const loadMyView = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({ listRows: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@repo/api/server", () => ({
  createAdminClient: vi.fn(async () => ({ db })),
}));
vi.mock("@repo/shared/big-events/view/load", () => ({ loadMyView }));
vi.mock("@/lib/actions/user", () => ({ getLoggedInUser }));
vi.mock("@/app/actions/locale", () => ({ getLocale: vi.fn(async () => "no") }));

const { readTrip, tripEventName } = await import("./trip");

const NOW = new Date("2027-01-14T12:00:00.000Z");
const BI_STUDENT = {
  profile: { student_id: "1234567" },
  user: { $id: "user-1", email: "s1234567@bi.no" },
};
const OTHER_ACCOUNT = {
  profile: { student_id: null },
  user: { $id: "user-2", email: "someone@example.com" },
};

beforeEach(() => {
  getLoggedInUser.mockReset();
  loadMyView.mockReset();
});

describe("what the trip page shows", () => {
  it("signed out: the event's name with a sign-in, after a look without an account", async () => {
    getLoggedInUser.mockResolvedValue(null);
    loadMyView.mockResolvedValue({
      eventName: "Vinterlekene 2027",
      status: "not_participant",
      travel: true,
    });

    expect(await readTrip("winter-games-2027", NOW)).toEqual({
      eventName: "Vinterlekene 2027",
      state: "signed_out",
      travel: true,
    });
    expect(loadMyView).toHaveBeenCalledWith({
      db,
      locale: "no",
      now: NOW,
      slug: "winter-games-2027",
      userId: "",
    });
  });

  it("signed in on the list: my view, in my language", async () => {
    const view = tripView("before");
    getLoggedInUser.mockResolvedValue(BI_STUDENT);
    loadMyView.mockResolvedValue({ status: "ok", view });

    expect(await readTrip("winter-games-2027", NOW)).toEqual({
      state: "ok",
      view,
    });
    expect(loadMyView).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "no", userId: "user-1" })
    );
  });

  it("signed in with BI but not on the list", async () => {
    getLoggedInUser.mockResolvedValue(BI_STUDENT);
    loadMyView.mockResolvedValue({
      eventName: "Vinterlekene 2027",
      status: "not_participant",
      travel: true,
    });
    expect(await readTrip("winter-games-2027", NOW)).toEqual({
      eventName: "Vinterlekene 2027",
      state: "not_on_list",
      travel: true,
    });
  });

  it("signed in without BI and not on the list: asked for BI", async () => {
    getLoggedInUser.mockResolvedValue(OTHER_ACCOUNT);
    loadMyView.mockResolvedValue({
      eventName: "Vinterlekene 2027",
      status: "not_participant",
      travel: true,
    });
    expect(await readTrip("winter-games-2027", NOW)).toEqual({
      eventName: "Vinterlekene 2027",
      state: "needs_bi",
      travel: true,
    });
  });

  it("over, signed in or not", async () => {
    loadMyView.mockResolvedValue({
      eventName: "Vinterlekene 2027",
      status: "over",
      travel: true,
    });
    getLoggedInUser.mockResolvedValue(null);
    expect(await readTrip("winter-games-2027", NOW)).toEqual({
      eventName: "Vinterlekene 2027",
      state: "over",
      travel: true,
    });
    getLoggedInUser.mockResolvedValue(BI_STUDENT);
    expect((await readTrip("winter-games-2027", NOW)).state).toBe("over");
  });

  it("carries whether the big event has travel, for its words (R25)", async () => {
    getLoggedInUser.mockResolvedValue(BI_STUDENT);
    loadMyView.mockResolvedValue({
      eventName: "Fadderuka 2027",
      status: "not_participant",
      travel: false,
    });
    expect(await readTrip("fadderuka-2027", NOW)).toEqual({
      eventName: "Fadderuka 2027",
      state: "not_on_list",
      travel: false,
    });
    loadMyView.mockResolvedValue({
      eventName: "Fadderuka 2027",
      status: "over",
      travel: false,
    });
    expect(await readTrip("fadderuka-2027", NOW)).toEqual({
      eventName: "Fadderuka 2027",
      state: "over",
      travel: false,
    });
  });

  it("not found, signed in or not", async () => {
    loadMyView.mockResolvedValue({ status: "not_found" });
    getLoggedInUser.mockResolvedValue(null);
    expect(await readTrip("no-such-trip", NOW)).toEqual({
      state: "not_found",
    });
    getLoggedInUser.mockResolvedValue(BI_STUDENT);
    expect(await readTrip("no-such-trip", NOW)).toEqual({
      state: "not_found",
    });
  });

  it.each([
    "Winter-Games",
    "winter games",
    "../etc",
    "",
    "x".repeat(121),
  ])("a slug no big event can have (%s) is not found without a lookup", async (slug) => {
    getLoggedInUser.mockResolvedValue(BI_STUDENT);
    expect(await readTrip(slug, NOW)).toEqual({ state: "not_found" });
    expect(loadMyView).not.toHaveBeenCalled();
  });
});

describe("the page title", () => {
  it("is the event's name when it is known", () => {
    expect(
      tripEventName({
        eventName: "Vinterlekene 2027",
        state: "signed_out",
        travel: true,
      })
    ).toBe("Vinterlekene 2027");
    expect(tripEventName({ state: "ok", view: tripView("during") })).toBe(
      "Winter Games 2027"
    );
    expect(tripEventName({ state: "not_found" })).toBe(null);
  });
});
