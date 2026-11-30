import { useEffect, useRef } from "react";

/**
 * Calls `refresh` every `intervalMs` while the browser tab is visible. It
 * stops while the tab is hidden and refreshes at once when it shows again,
 * so a board left open in a background tab costs nothing.
 */
export function useRefreshWhileVisible(
  refresh: () => unknown,
  intervalMs: number
): void {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      timer ??= setInterval(() => latest.current(), intervalMs);
    };
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stop();
      } else if (timer === null) {
        latest.current();
        start();
      }
    };
    if (document.visibilityState !== "hidden") {
      start();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [intervalMs]);
}
