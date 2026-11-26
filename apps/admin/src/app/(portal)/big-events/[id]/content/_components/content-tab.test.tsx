import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  spyOn,
  test,
} from "bun:test";
import { act } from "react";
import type { ContentItem } from "@/lib/big-events/content/items";
import type { BigEventUpdateValues } from "@/lib/big-events/form-schema";
import {
  findButton,
  findByAriaLabel,
  findElements,
  type TestElement,
} from "@/test/react-dom-harness";
import {
  bigEventActions,
  click,
  contentActions,
  createMounter,
  installContentMocks,
  refresh,
  resetToasts,
  settle,
  toast,
  type,
} from "./test-setup";

installContentMocks();

const saveContent = spyOn(contentActions, "saveContent").mockImplementation(
  async () => ({ id: "new", ok: true })
);
const deleteContent = spyOn(contentActions, "deleteContent").mockImplementation(
  async () => ({ ok: true })
);
const moveContent = spyOn(contentActions, "moveContent").mockImplementation(
  async () => ({ ok: true })
);
const updateBigEvent = spyOn(
  bigEventActions,
  "updateBigEvent"
).mockImplementation(async () => ({ ok: true }));
afterAll(() => {
  for (const spy of [saveContent, deleteContent, moveContent, updateBigEvent]) {
    spy.mockRestore();
  }
});

const { ContentTab } = await import("./content-tab");

const mounter = createMounter();
afterEach(() => mounter.unmount());
afterAll(() => mounter.restore());
beforeEach(() => {
  for (const spy of [saveContent, deleteContent, moveContent, updateBigEvent]) {
    spy.mockClear();
  }
  refresh.mockClear();
  resetToasts();
});

function item(id: string, overrides: Partial<ContentItem>): ContentItem {
  return {
    auto_lang: null,
    body_en: null,
    body_no: null,
    email: null,
    emergency: null,
    ends_at: null,
    id,
    kind: "checklist",
    name: null,
    note_en: null,
    note_no: null,
    phone: null,
    place_en: null,
    place_no: null,
    sort: 0,
    starts_at: null,
    title_en: null,
    title_no: null,
    url: null,
    ...overrides,
  };
}

const sleepingBag = item("c1", {
  auto_lang: "no",
  title_en: "Bring a sleeping bag",
  title_no: "Ta med sovepose",
});
const skiPass = item("c2", {
  sort: 1,
  title_en: "Buy a ski pass",
  title_no: "Kjøp heiskort",
});
const party = item("p1", {
  ends_at: "2027-01-25T01:00:00.000Z",
  kind: "programme",
  place_en: "Main hall",
  starts_at: "2027-01-24T23:30:00.000Z",
  title_en: "Party",
});
const leader = item("k1", {
  emergency: true,
  kind: "contact",
  name: "Kari Nordmann",
  phone: "+47 900 00 000",
  title_en: "Trip lead",
});
const settings: BigEventUpdateValues = {
  campus_id: "2",
  department_id: null,
  ends_at: "2027-01-27T12:00:00.000Z",
  group_checkin_enabled: false,
  hero_image_url: "",
  name_en: "",
  name_no: "Winter Games",
  place_address: "",
  place_name: "Hemsedal",
  starts_at: "2027-01-24T08:00:00.000Z",
  status: "published",
  travel_enabled: true,
};

const props = {
  bigEventId: "b1",
  canEdit: true,
  checklist: { membership: true, ticket: true },
  items: [party, sleepingBag, skiPass, leader],
  settings,
};

function byRole(container: TestElement, role: string): TestElement {
  const found = findElements(
    container,
    (element) => element.getAttribute("role") === role
  )[0];
  if (!found) {
    throw new Error(`No ${role}`);
  }
  return found;
}

/** The harness has no implicit submission, so the form gets the event itself. */
async function submit(dialog: TestElement): Promise<void> {
  const [form] = findElements(dialog, (element) => element.tagName === "FORM");
  await act(async () => {
    form?.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true })
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await settle();
}

describe("ContentTab", () => {
  test("adds a programme item with Oslo time", async () => {
    const container = await mounter.mount(ContentTab, props);
    await click(findButton(container, "Add programme item"));
    const dialog = byRole(container, "dialog");
    await type(findByAriaLabel(dialog, "Title"), "Ski race");
    await type(findByAriaLabel(dialog, "Starts: date"), "2027-01-24");
    await type(findByAriaLabel(dialog, "Starts: time"), "14:00");
    await submit(dialog);

    expect(saveContent).toHaveBeenCalledTimes(1);
    // 14:00 in Oslo in winter is 13:00 UTC; nothing in Norwegian is sent.
    expect(saveContent.mock.calls[0]).toEqual([
      "b1",
      {
        ends_at: null,
        kind: "programme",
        lang: "en",
        note: "",
        place: "",
        starts_at: "2027-01-24T13:00:00.000Z",
        title: "Ski race",
      },
    ]);
    expect(toast.success).toHaveBeenCalledWith("Added");
    expect(refresh).toHaveBeenCalled();
  });

  test("the programme is grouped by Oslo day", async () => {
    const container = await mounter.mount(ContentTab, props);
    // 23:30 UTC on Sunday is 00:30 on Monday in Oslo.
    expect(container.textContent).toContain("Monday 25 January");
    expect(container.textContent).toContain("00:30–02:00");
    expect(container.textContent).toContain("Main hall");
  });

  test("shows the automatic translation badge", async () => {
    const container = await mounter.mount(ContentTab, props);
    await click(findByAriaLabel(container, "Edit Bring a sleeping bag"));
    let dialog = byRole(container, "dialog");
    expect(dialog.textContent).toContain("Automatically translated");
    expect(dialog.textContent).toContain(
      "We fill the other language for you. If you change it by hand, we leave it alone."
    );
    expect(
      findByAriaLabel(dialog, "What they need to do in Norwegian").value
    ).toBe("Ta med sovepose");
    await click(findButton(dialog, "Cancel"));

    await click(findByAriaLabel(container, "Edit Buy a ski pass"));
    dialog = byRole(container, "dialog");
    expect(dialog.textContent).not.toContain("Automatically translated");
  });

  test("the other language is sent only when it was changed", async () => {
    const container = await mounter.mount(ContentTab, props);
    await click(findByAriaLabel(container, "Edit Bring a sleeping bag"));
    let dialog = byRole(container, "dialog");
    await submit(dialog);
    expect(saveContent.mock.calls[0]?.[1]).toEqual({
      id: "c1",
      kind: "checklist",
      lang: "en",
      title: "Bring a sleeping bag",
    });

    await click(findByAriaLabel(container, "Edit Bring a sleeping bag"));
    dialog = byRole(container, "dialog");
    await type(
      findByAriaLabel(dialog, "What they need to do in Norwegian"),
      "Husk sovepose"
    );
    expect(dialog.textContent).not.toContain("Automatically translated");
    await submit(dialog);
    expect(saveContent.mock.calls[1]?.[1]).toMatchObject({
      other: { title: "Husk sovepose" },
    });
  });

  test("read-only without settings access", async () => {
    const container = await mounter.mount(ContentTab, {
      ...props,
      canEdit: false,
      settings: null,
    });
    const text = container.textContent;
    expect(text).toContain("Bring a sleeping bag");
    expect(text).toContain("Kari Nordmann");
    expect(text).toContain("Emergency");
    expect(text).toContain("Ticket connected to the app");
    expect(text).toContain("Valid membership");
    // No add, edit, delete, move or switches.
    expect(
      findElements(container, (element) => element.tagName === "BUTTON")
    ).toHaveLength(0);
    expect(text).not.toContain("Add item");
  });

  test("deleting asks first", async () => {
    const container = await mounter.mount(ContentTab, props);
    await click(findByAriaLabel(container, "Delete Buy a ski pass"));
    expect(deleteContent).not.toHaveBeenCalled();
    const dialog = byRole(container, "alertdialog");
    expect(dialog.textContent).toContain("Delete Buy a ski pass?");
    await click(findButton(dialog, "Delete"));
    expect(deleteContent).toHaveBeenCalledWith("c2");
    expect(toast.success).toHaveBeenCalledWith("Deleted");
  });

  test("moving says why it was refused, in plain words", async () => {
    moveContent.mockImplementationOnce(async () => ({
      error: "no_access",
      ok: false,
    }));
    const container = await mounter.mount(ContentTab, props);
    const up = findByAriaLabel(container, "Move Bring a sleeping bag up");
    expect(up.hasAttribute("disabled")).toBe(true);
    await click(findByAriaLabel(container, "Move Bring a sleeping bag down"));
    expect(moveContent).toHaveBeenCalledWith("c1", "down");
    expect(toast.error).toHaveBeenCalledWith(
      "You can't change the content of this big event."
    );
  });

  test("the checklist's automatic items are switched in the settings", async () => {
    const container = await mounter.mount(ContentTab, props);
    const [ticket] = findElements(
      container,
      (element) => element.getAttribute("role") === "switch"
    );
    expect(ticket?.getAttribute("aria-checked")).toBe("true");
    await click(ticket as TestElement);
    expect(updateBigEvent).toHaveBeenCalledWith("b1", {
      ...settings,
      checklist_ticket: false,
    });
    expect(refresh).toHaveBeenCalled();
  });
});
