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
import type { CheckinGrantView } from "@/lib/big-events/checkin/grants";
import type {
  CheckinGrantsList,
  CheckinInviteAnswer,
} from "@/lib/big-events/checkin/results";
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
  settle,
  toast,
  type,
} from "./test-setup";

installContentMocks();

const DEFAULT_END = "2027-01-28T17:00:00.000Z";

const kari: CheckinGrantView = {
  allBuses: true,
  buses: [],
  canManage: true,
  createdAt: "2027-01-20T12:00:00.000Z",
  email: "kari@biso.no",
  expiresAt: DEFAULT_END,
  id: "g1",
  invitedAt: "2027-01-20T12:00:00.000Z",
  name: "Kari Nordmann",
  otherCampusBuses: 0,
  revokedAt: null,
  status: "active",
};
const per: CheckinGrantView = {
  ...kari,
  allBuses: false,
  buses: [{ id: "b2", name: "Bus 2" }],
  canManage: false,
  email: "per@biso.no",
  expiresAt: "2027-01-25T11:00:00.000Z",
  id: "g2",
  name: null,
  otherCampusBuses: 1,
  status: "expired",
};
const list: CheckinGrantsList = {
  buses: [
    { contactName: null, id: "b2", name: "Bus 2" },
    { contactName: "Nils Hansen", id: "b4", name: "Bus 4" },
  ],
  canGrantAllBuses: true,
  canManage: true,
  contacts: [
    {
      busId: "b9",
      busName: "Bus 9",
      name: "Berit Bergensen",
      userId: "u-berit",
    },
  ],
  defaultExpiresAt: DEFAULT_END,
  grants: [kari, per],
  ok: true,
};

const answer = (email: string): CheckinInviteAnswer => ({
  emailed: true,
  grant: { ...kari, email, id: "new" },
  merged: false,
  ok: true,
});

const listCheckinGrants = spyOn(
  checkinActions,
  "listCheckinGrants"
).mockImplementation(async () => list);
const inviteCheckinHelper = spyOn(
  checkinActions,
  "inviteCheckinHelper"
).mockImplementation(async (_id, input) => answer(input.email));
const resendCheckinInvite = spyOn(
  checkinActions,
  "resendCheckinInvite"
).mockImplementation(async () => answer("kari@biso.no"));
const revokeCheckinGrant = spyOn(
  checkinActions,
  "revokeCheckinGrant"
).mockImplementation(async () => ({
  grant: { ...kari, status: "revoked" },
  ok: true,
}));
const spies = [
  listCheckinGrants,
  inviteCheckinHelper,
  resendCheckinInvite,
  revokeCheckinGrant,
];
afterAll(() => {
  for (const spy of spies) {
    spy.mockRestore();
  }
});

const { HelpersSection } = await import("./helpers-section");

const mounter = createMounter();
afterEach(() => mounter.unmount());
afterAll(() => mounter.restore());
beforeEach(() => {
  for (const spy of spies) {
    spy.mockClear();
  }
  resetToasts();
});

const props = { bigEventId: "b1", initial: list };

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

function rowWith(container: TestElement, text: string): TestElement {
  const row = findElements(
    container,
    (element) => element.tagName === "LI" && element.textContent.includes(text)
  )[0];
  if (!row) {
    throw new Error(`No row with ${text}`);
  }
  return row;
}

const buttons = (root: TestElement) =>
  findElements(root, (element) => element.tagName === "BUTTON");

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

describe("HelpersSection", () => {
  test("adds a helper limited to one bus", async () => {
    const container = await mounter.mount(HelpersSection, props);
    await click(findButton(container, "Add someone"));
    const dialog = byRole(container, "dialog");
    // Nothing is chosen at first, not even for full access (ruling R14).
    for (const name of ["All buses", "Bus 2", "Bus 4"]) {
      expect(findButton(dialog, name).getAttribute("aria-pressed")).toBe(
        "false"
      );
    }
    // The bus pills are one named group.
    const [group] = findElements(
      dialog,
      (element) => element.tagName === "FIELDSET"
    );
    expect(group?.getAttribute("aria-label")).toBe("Buses");
    expect(group?.textContent).toContain("Bus 2");
    await type(findByAriaLabel(dialog, "Email"), "ola@biso.no");
    await type(findByAriaLabel(dialog, "Name"), "Ola Hansen");
    await click(findButton(dialog, "All buses"));
    await click(findButton(dialog, "Bus 2"));
    expect(findButton(dialog, "All buses").getAttribute("aria-pressed")).toBe(
      "false"
    );
    await submit(dialog);

    // The end was left at the default, so the server's default applies.
    expect(inviteCheckinHelper).toHaveBeenCalledWith("b1", {
      busIds: ["b2"],
      email: "ola@biso.no",
      expiresAt: null,
      name: "Ola Hansen",
    });
    expect(toast.success).toHaveBeenCalledWith("Invite sent to ola@biso.no");
    expect(listCheckinGrants).toHaveBeenCalledWith("b1");
    expect(
      findElements(
        container,
        (element) => element.getAttribute("role") === "dialog"
      )
    ).toHaveLength(0);
  });

  test("an empty bus choice isn't sent", async () => {
    const container = await mounter.mount(HelpersSection, props);
    await click(findButton(container, "Add someone"));
    const dialog = byRole(container, "dialog");
    await type(findByAriaLabel(dialog, "Email"), "ola@biso.no");
    await submit(dialog);
    expect(inviteCheckinHelper).not.toHaveBeenCalled();
    expect(dialog.textContent).toContain("Choose at least one bus.");
  });

  test("inviting someone who already has access says what they have now", async () => {
    inviteCheckinHelper.mockImplementationOnce(async () => ({
      emailed: true,
      grant: {
        ...kari,
        allBuses: false,
        buses: [
          { id: "b2", name: "Bus 2" },
          { id: "b4", name: "Bus 4" },
        ],
      },
      merged: true,
      ok: true,
    }));
    const container = await mounter.mount(HelpersSection, props);
    await click(findButton(container, "Add someone"));
    const dialog = byRole(container, "dialog");
    await type(findByAriaLabel(dialog, "Email"), "kari@biso.no");
    await click(findButton(dialog, "Bus 4"));
    await submit(dialog);
    expect(toast.success).toHaveBeenCalledWith(
      "Kari Nordmann already had access. Their buses are now: Bus 2, Bus 4."
    );
  });

  test("an invite for access that has already ended says so", async () => {
    inviteCheckinHelper.mockImplementationOnce(async () => ({
      error: "ended",
      ok: false,
    }));
    const container = await mounter.mount(HelpersSection, props);
    await click(findButton(container, "Add someone"));
    const dialog = byRole(container, "dialog");
    await type(findByAriaLabel(dialog, "Email"), "ola@biso.no");
    await click(findButton(dialog, "Bus 2"));
    await submit(dialog);
    expect(toast.error).toHaveBeenCalledWith("This access has already ended.");
  });

  test("the invite is sent once, however often it is clicked", async () => {
    let release: () => void = () => undefined;
    inviteCheckinHelper.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve(answer("ola@biso.no"));
        })
    );
    const container = await mounter.mount(HelpersSection, props);
    await click(findButton(container, "Add someone"));
    const dialog = byRole(container, "dialog");
    await type(findByAriaLabel(dialog, "Email"), "ola@biso.no");
    await click(findButton(dialog, "Bus 2"));
    await submit(dialog);
    await submit(dialog);
    expect(inviteCheckinHelper).toHaveBeenCalledTimes(1);
    expect(findButton(dialog, "Send invite").hasAttribute("disabled")).toBe(
      true
    );
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await settle();
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  test("the form says what is missing before sending", async () => {
    const container = await mounter.mount(HelpersSection, props);
    await click(findButton(container, "Add someone"));
    const dialog = byRole(container, "dialog");
    await type(findByAriaLabel(dialog, "Email"), "ola");
    await click(findButton(dialog, "Bus 2"));
    await click(findButton(dialog, "Bus 2"));
    await type(findByAriaLabel(dialog, "Access ends: date"), "2020-01-01");
    await submit(dialog);
    expect(inviteCheckinHelper).not.toHaveBeenCalled();
    expect(dialog.textContent).toContain(
      "Write an email address, like name@example.com."
    );
    expect(dialog.textContent).toContain("Choose at least one bus.");
    expect(dialog.textContent).toContain(
      "Choose a date and time in the future."
    );
  });

  test("gives a bus contact access with their name and only their bus", async () => {
    const container = await mounter.mount(HelpersSection, props);
    const row = rowWith(container, "Nils Hansen");
    expect(row.textContent).toContain("Bus 4");
    expect(row.textContent).toContain("Not linked to an account");
    await click(findByAriaLabel(row, "Give the bus contact access: Bus 4"));
    const dialog = byRole(container, "dialog");
    expect(findByAriaLabel(dialog, "Name").value).toBe("Nils Hansen");
    expect(findButton(dialog, "Bus 4").getAttribute("aria-pressed")).toBe(
      "true"
    );
    expect(findButton(dialog, "All buses").getAttribute("aria-pressed")).toBe(
      "false"
    );
    await type(findByAriaLabel(dialog, "Email"), "nils@biso.no");
    await submit(dialog);
    expect(inviteCheckinHelper).toHaveBeenCalledWith("b1", {
      busIds: ["b4"],
      email: "nils@biso.no",
      expiresAt: null,
      name: "Nils Hansen",
    });
  });

  test("lists helpers and the automatic bus contacts", async () => {
    const container = await mounter.mount(HelpersSection, props);
    const kariRow = rowWith(container, "kari@biso.no");
    for (const text of [
      "Kari Nordmann",
      "All buses",
      "Active",
      "Access ends 28 Jan 18:00",
      "Invite sent 20 Jan 13:00",
    ]) {
      expect(kariRow.textContent).toContain(text);
    }
    const perRow = rowWith(container, "per@biso.no");
    for (const text of [
      "Bus 2",
      "1 bus on another campus",
      "Expired",
      "Access ended 25 Jan 12:00",
    ]) {
      expect(perRow.textContent).toContain(text);
    }
    // Per's grant names another campus's bus: read-only here (R10).
    expect(buttons(perRow)).toHaveLength(0);

    const berit = rowWith(container, "Berit Bergensen");
    expect(berit.textContent).toContain("Bus 9");
    expect(berit.textContent).toContain("Bus contact (automatic)");
    expect(buttons(berit)).toHaveLength(0);
  });

  test("resends, and says why when it can't", async () => {
    const container = await mounter.mount(HelpersSection, props);
    await click(findByAriaLabel(container, "Resend: Kari Nordmann"));
    expect(resendCheckinInvite).toHaveBeenCalledWith("g1");
    expect(toast.success).toHaveBeenCalledWith("Invite sent again");

    resendCheckinInvite.mockImplementationOnce(async () => ({
      error: "invalid",
      ok: false,
    }));
    await click(findByAriaLabel(container, "Resend: Kari Nordmann"));
    expect(toast.error).toHaveBeenCalledWith(
      "This access has ended, so there's nothing to resend."
    );

    resendCheckinInvite.mockImplementationOnce(async () => ({
      error: "ended",
      ok: false,
    }));
    await click(findByAriaLabel(container, "Resend: Kari Nordmann"));
    expect(toast.error).toHaveBeenLastCalledWith(
      "This access has already ended."
    );
  });

  test("revoking asks first", async () => {
    const container = await mounter.mount(HelpersSection, props);
    await click(findByAriaLabel(container, "Revoke access for Kari Nordmann"));
    expect(revokeCheckinGrant).not.toHaveBeenCalled();
    const dialog = byRole(container, "alertdialog");
    expect(dialog.textContent).toContain("Revoke access for Kari Nordmann?");
    await click(findButton(dialog, "Revoke"));
    expect(revokeCheckinGrant).toHaveBeenCalledWith("g1");
    expect(toast.success).toHaveBeenCalledWith("Access removed");
    expect(listCheckinGrants).toHaveBeenCalledWith("b1");
  });

  test("read-only without the rights", async () => {
    const container = await mounter.mount(HelpersSection, {
      ...props,
      initial: {
        ...list,
        buses: [],
        canGrantAllBuses: false,
        canManage: false,
        grants: [{ ...kari, canManage: false }],
      },
    });
    expect(container.textContent).toContain("Kari Nordmann");
    expect(container.textContent).toContain("Bus contact (automatic)");
    expect(buttons(container)).toHaveLength(0);
  });
});
