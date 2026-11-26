import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { findElements } from "@/test/react-dom-harness";
import {
  createMounter,
  installContentMocks,
} from "../[id]/content/_components/test-setup";

installContentMocks();

const { BigEventTabs } = await import("./big-event-tabs");

const mounter = createMounter();
afterEach(() => mounter.unmount());
afterAll(() => mounter.restore());

const labels = {
  content: "Content",
  groups: "Groups",
  messages: "Messages",
  participants: "Participants",
  settings: "Settings",
};

describe("BigEventTabs", () => {
  test("the tab sits after Groups", async () => {
    const container = await mounter.mount(BigEventTabs, {
      bigEventId: "b1",
      labels,
      showSettings: true,
    });
    const links = findElements(container, (element) => element.tagName === "A");
    expect(links.map((link) => link.textContent)).toEqual([
      "Participants",
      "Groups",
      "Content",
      "Messages",
      "Settings",
    ]);
    const content = links[2];
    expect(content?.getAttribute("href")).toBe("/big-events/b1/content");
  });

  test("everyone with access sees Content, also without Settings", async () => {
    const container = await mounter.mount(BigEventTabs, {
      bigEventId: "b1",
      labels,
      showSettings: false,
    });
    const names = findElements(
      container,
      (element) => element.tagName === "A"
    ).map((link) => link.textContent);
    expect(names).toContain("Content");
    expect(names).not.toContain("Settings");
  });
});
