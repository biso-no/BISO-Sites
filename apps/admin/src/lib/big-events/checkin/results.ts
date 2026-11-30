import type { BoardBus } from "@repo/shared/big-events/checkin/board";
import type { BusListPerson } from "@repo/shared/big-events/checkin/bus-list";
import type {
  CheckinBusRef,
  CheckinContactView,
  CheckinGrantView,
} from "./grants";

/** What the Check-in tab's actions answer when they succeed (plan K7). */

export interface CheckinGrantsList {
  /** The buses the caller may name in a grant (ruling R10). */
  buses: CheckinBusRef[];
  /** Full access only: a grant for every bus. */
  canGrantAllBuses: boolean;
  /** Whether the caller may add grants at all; each grant says if it may manage it. */
  canManage: boolean;
  /** The automatic helpers, read-only. */
  contacts: CheckinContactView[];
  /** The end a new grant gets: the big event's end + 1 day. */
  defaultExpiresAt: string;
  grants: CheckinGrantView[];
  ok: true;
}

export interface CheckinGrantAnswer {
  grant: CheckinGrantView;
  ok: true;
}

export interface CheckinInviteAnswer extends CheckinGrantAnswer {
  /** False when the email couldn't be sent; the grant is kept. */
  emailed: boolean;
}

export interface CheckinBoardBus extends BoardBus {
  /** Whether the caller may tick and undo on this bus. */
  canTick: boolean;
}

export interface CheckinBoard {
  buses: CheckinBoardBus[];
  ok: true;
}

export interface CheckinTickAnswer {
  ok: true;
  onBoard: number;
  person: BusListPerson;
  total: number;
}
