import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";
import type { BoardLeg } from "@repo/shared/big-events/checkin/board";
import type { CheckinBoardBus } from "@/lib/big-events/checkin/results";
import {
  findButton,
  findByAriaLabel,
  findElements,
  type TestElement,
} from "@/test/react-dom-harness";
import {
  checkinActions,
  click,
  createMounter,
  installContentMocks,
  resetToasts,
  toast,
} from "./test-setup";

installContentMocks();

const kari = {
  at: "2027-01-24T07:10:00.000Z",
  method: "scan" as const,
  name: "Kari Nordmann",
  participantId: "kari",
};
const ola = {
  name: "Ola Hansen",
  participantId: "ola",
  phone: "+47 910 00 002",
};

function leg(fields: Partial<BoardLeg>): BoardLeg {
  return { missing: [], onBoard: 0, onBoardPeople: [], total: 0, ...fields };
}

function bus2(out: Partial<BoardLeg>): CheckinBoardBus {
  return {
    campusId: "1",
    canTick: true,
    departsAt: {
      home: "2027-01-27T10:00:00.000Z",
      out: "2027-01-24T06:30:00.000Z",
    },
    id: "b2",
    legs: {
      home: leg({
        missing: [
          { name: "Kari Nordmann", participantId: "kari", phone: null },
          ola,
        ],
        total: 2,
      }),
      out: leg(out),
    },
    name: "Bus 2",
  };
}

const before = bus2({
  missing: [ola],
  onBoard: 1,
  onBoardPeople: [kari],
  total: 2,
});
const after = bus2({
  onBoard: 2,
  onBoardPeople: [
    kari,
    {
      at: "2027-01-24T07:20:00.000Z",
      method: "manual",
      name: "Ola Hansen",
      participantId: "ola",
    },
  ],
  total: 2,
});
const bus4: CheckinBoardBus = {
  campusId: "1",
  canTick: true,
  departsAt: { home: null, out: null },
  id: "b4",
  legs: {
    home: leg({}),
    out: leg({
      missing: [{ name: "Per Olsen", participantId: "per", phone: null }],
      total: 1,
    }),
  },
  name: "Bus 4",
};

const getCheckinBoard = spyOn(
  checkinActions,
  "getCheckinBoard"
).mockImplementation(async () => ({ buses: [after, bus4], ok: true }));
const tickFromAdmin = spyOn(checkinActions, "tickFromAdmin").mockImplementation(
  async () => ({
    ok: true,
    onBoard: 2,
    person: {
      at: "2027-01-24T07:20:00.000Z",
      checkedIn: true,
      method: "manual",
      name: "Ola Hansen",
      participantId: "ola",
      phone: "+47 910 00 002",
      rodeOut: false,
    },
    total: 2,
  })
);
afterAll(() => {
  getCheckinBoard.mockRestore();
  tickFromAdmin.mockRestore();
});

const { LiveBoard } = await import("./live-board");

const mounter = createMounter();
afterEach(() => mounter.unmount());
afterAll(() => mounter.restore());
beforeEach(() => {
  getCheckinBoard.mockClear();
  tickFromAdmin.mockClear();
  resetToasts();
});

const props = {
  bigEventId: "b1",
  buses: [before, bus4],
  initialLeg: "out" as const,
  loadedAt: "2027-01-24T07:15:00.000Z",
};

function cards(container: TestElement): TestElement[] {
  return findElements(container, (element) => element.tagName === "ARTICLE");
}

const buttons = (root: TestElement) =>
  findElements(root, (element) => element.tagName === "BUTTON");

describe("LiveBoard", () => {
  test("shows counts and missing names per bus", async () => {
    const container = await mounter.mount(LiveBoard, props);
    const [first, second] = cards(container);
    const one = first?.textContent ?? "";
    expect(one).toContain("Bus 2");
    expect(one).toContain("1/2");
    expect(one).toContain("Missing (1)");
    expect(one).toContain("Ola Hansen");
    expect(one).toContain("+47 910 00 002");
    expect(one).toContain("On board (1)");
    expect(one).toContain("Kari Nordmann");
    const call = findElements(
      first as TestElement,
      (element) => element.tagName === "A"
    )[0];
    expect(call?.getAttribute("href")).toBe("tel:+4791000002");

    const two = second?.textContent ?? "";
    expect(two).toContain("Bus 4");
    expect(two).toContain("0/1");
    expect(two).toContain("Per Olsen");
    expect(two).toContain("No phone");
    expect(container.textContent).toContain("Updated 08:15");

    // The other leg: both are still missing on the way home.
    await click(findButton(container, "Home"));
    const home = cards(container)[0]?.textContent ?? "";
    expect(home).toContain("0/2");
    expect(home).toContain("Missing (2)");
  });

  test("ticks and undoes", async () => {
    const container = await mounter.mount(LiveBoard, props);
    await click(findByAriaLabel(container, "Check in Ola Hansen"));
    expect(tickFromAdmin).toHaveBeenCalledWith("b1", {
      busId: "b2",
      leg: "out",
      participantId: "ola",
      undo: false,
    });
    expect(toast.success).toHaveBeenCalledWith("Ola Hansen is checked in");
    // The board is loaded again right after the tick.
    expect(getCheckinBoard).toHaveBeenCalledWith("b1");
    const card = cards(container)[0]?.textContent ?? "";
    expect(card).toContain("2/2");
    expect(card).toContain("Everyone is on board.");

    await click(findByAriaLabel(container, "Undo check-in for Ola Hansen"));
    expect(tickFromAdmin).toHaveBeenLastCalledWith("b1", {
      busId: "b2",
      leg: "out",
      participantId: "ola",
      undo: true,
    });
    expect(toast.success).toHaveBeenLastCalledWith(
      "Ola Hansen is no longer checked in"
    );
    expect(getCheckinBoard).toHaveBeenCalledTimes(2);
  });

  test("a refused tick says why and loads the board again", async () => {
    tickFromAdmin.mockImplementationOnce(async () => ({
      error: "not_on_bus",
      ok: false,
    }));
    const container = await mounter.mount(LiveBoard, props);
    await click(findByAriaLabel(container, "Check in Ola Hansen"));
    expect(toast.error).toHaveBeenCalledWith(
      "This person isn't on this bus any more. The board is updated."
    );
    expect(getCheckinBoard).toHaveBeenCalledTimes(1);
  });

  test("a bus the caller can't tick shows its numbers without buttons", async () => {
    const container = await mounter.mount(LiveBoard, {
      ...props,
      buses: [{ ...before, canTick: false }],
    });
    const [card] = cards(container);
    expect(card?.textContent).toContain("1/2");
    expect(card?.textContent).toContain("Ola Hansen");
    expect(card?.textContent).toContain("Kari Nordmann");
    expect(buttons(card as TestElement)).toHaveLength(0);
  });

  test("without buses it says where to add them", async () => {
    const container = await mounter.mount(LiveBoard, { ...props, buses: [] });
    expect(container.textContent).toContain(
      "No buses yet. Add them on the Groups tab."
    );
  });
});
