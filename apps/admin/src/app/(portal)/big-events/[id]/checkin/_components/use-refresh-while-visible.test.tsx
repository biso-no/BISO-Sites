import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { act } from "react";
import { createMounter, installContentMocks, settle } from "./test-setup";

installContentMocks();

const { useRefreshWhileVisible } = await import("./use-refresh-while-visible");

const mounter = createMounter();
afterEach(() => mounter.unmount());
afterAll(() => mounter.restore());

function Probe({
  intervalMs,
  refresh,
}: {
  intervalMs: number;
  refresh: () => void;
}) {
  useRefreshWhileVisible(refresh, intervalMs);
  return null;
}

async function show(state: "hidden" | "visible"): Promise<void> {
  await act(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: state,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

test("refreshes on a timer only while the tab is visible", async () => {
  const refresh = mock(() => undefined);
  await mounter.mount(Probe, { intervalMs: 5, refresh });
  await settle(40);
  expect(refresh.mock.calls.length).toBeGreaterThan(1);

  await show("hidden");
  refresh.mockClear();
  await settle(40);
  expect(refresh).not.toHaveBeenCalled();

  // Back in view: at once, then on the timer again.
  await show("visible");
  expect(refresh).toHaveBeenCalledTimes(1);
  await settle(40);
  expect(refresh.mock.calls.length).toBeGreaterThan(1);

  await mounter.unmount();
  refresh.mockClear();
  await settle(40);
  expect(refresh).not.toHaveBeenCalled();
});
