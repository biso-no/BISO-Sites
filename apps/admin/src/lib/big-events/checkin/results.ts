import type { BoardBus } from "@repo/shared/big-events/checkin/board";
import type { BusListPerson } from "@repo/shared/big-events/checkin/bus-list";
import type { GroupLeg } from "@repo/shared/big-events/tables";
import type {
  CheckinContactView,
  CheckinGrantView,
  GrantableBus,
} from "./grants";

/** What the Check-in tab's actions answer when they succeed (plan K7). */

export interface CheckinGrantsList {
  /** The buses the caller may name in a grant (ruling R10). */
  buses: GrantableBus[];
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

export interface CheckinEmailAnswer extends CheckinGrantAnswer {
  /** False when the email couldn't be sent; the grant is kept. */
  emailed: boolean;
}

export interface CheckinInviteAnswer extends CheckinEmailAnswer {
  /**
   * The account already had access the caller manages, and the invite added
   * to it (ruling R13): `grant` shows the buses they have now.
   */
  merged: boolean;
}

export interface CheckinBoardBus extends BoardBus {
  /** Whether the caller may tick and undo on this bus. */
  canTick: boolean;
  /** When the bus leaves on each leg, for the leg the board opens on. */
  departsAt: Record<GroupLeg, string | null>;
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
