import { mock } from "bun:test";
import {
  createContext,
  createElement,
  type ReactNode,
  useContext,
} from "react";
import { installMocks } from "../../messages/_components/test-setup";

/**
 * What the Content tab's component tests share, on top of the Messages
 * tab's setup: Radix dialogs rendered inline, a router whose `refresh` can
 * be checked, and the actions on their modules so spies replace them.
 * Import it before the components (`await import`).
 */

export {
  click,
  createMounter,
  resetToasts,
  settle,
  toast,
  type,
} from "../../messages/_components/test-setup";

export const refresh = mock(() => undefined);

// Radix dialogs portal into `document.body` and lean on browser APIs this
// harness lacks, so dialogs render inline: content only while open, Cancel
// closes them.
type Slot = { children?: ReactNode } & Record<string, unknown>;
interface DialogState {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}
const DialogOpen = createContext<DialogState>({
  onOpenChange: () => undefined,
  open: false,
});
const passThrough =
  (tag: string) =>
  ({ children }: Slot) =>
    createElement(tag, {}, children);
const dialogRoot = ({ children, onOpenChange, open }: Slot) =>
  createElement(
    DialogOpen.Provider,
    {
      value: {
        onOpenChange:
          (onOpenChange as DialogState["onOpenChange"]) ?? (() => undefined),
        open: Boolean(open),
      },
    },
    children
  );
const dialogContent =
  (role: string) =>
  ({ children }: Slot) =>
    useContext(DialogOpen).open
      ? createElement("div", { role }, children)
      : null;

const actualNavigation = await import("next/navigation");
const actualAlertDialog = await import("@repo/ui/components/ui/alert-dialog");
const actualDialog = await import("@repo/ui/components/ui/dialog");

export function installContentMocks(): void {
  installMocks();
  mock.module("next/navigation", () => ({
    ...actualNavigation,
    usePathname: () => "/big-events/b1/content",
    useRouter: () => ({ refresh }),
  }));
  mock.module("@repo/ui/components/ui/alert-dialog", () => ({
    ...actualAlertDialog,
    AlertDialog: dialogRoot,
    AlertDialogCancel({ children, disabled }: Slot) {
      const { onOpenChange } = useContext(DialogOpen);
      return createElement(
        "button",
        { disabled, onClick: () => onOpenChange(false), type: "button" },
        children
      );
    },
    AlertDialogContent: dialogContent("alertdialog"),
    AlertDialogDescription: passThrough("p"),
    AlertDialogFooter: passThrough("div"),
    AlertDialogHeader: passThrough("div"),
    AlertDialogTitle: passThrough("h2"),
  }));
  mock.module("@repo/ui/components/ui/dialog", () => ({
    ...actualDialog,
    Dialog: dialogRoot,
    DialogContent: dialogContent("dialog"),
    DialogDescription: passThrough("p"),
    DialogFooter: passThrough("div"),
    DialogHeader: passThrough("div"),
    DialogTitle: passThrough("h2"),
  }));
}

installContentMocks();

/** The actions, on their modules so the components see the spies. */
export const contentActions = await import(
  "../../../../_actions/big-event-content"
);
export const bigEventActions = await import("../../../../_actions/big-events");
