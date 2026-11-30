import { installContentMocks } from "../../content/_components/test-setup";

/**
 * What the Check-in tab's component tests share: the Content tab's setup
 * (real English copy, toasts, inline dialogs) and the check-in actions on
 * their module, so spies replace them. Import it before the components
 * (`await import`).
 */

export {
  click,
  createMounter,
  installContentMocks,
  resetToasts,
  settle,
  toast,
  type,
} from "../../content/_components/test-setup";

installContentMocks();

export const checkinActions = await import(
  "../../../../_actions/big-event-checkin"
);
