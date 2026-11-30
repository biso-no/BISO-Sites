import "server-only";

import { isSmtpConfigured, sendEmail } from "@repo/connectors/email";
import { grantEndsAt } from "@repo/shared/big-events/checkin/grant-status";
import { buildCheckinInviteEmail } from "@repo/shared/big-events/checkin/invite-email";
import type {
  BigEventCheckinGrantRow,
  BigEventRow,
} from "@repo/shared/big-events/types";
import type { CheckinBus } from "./grants";

const DEFAULT_ANDROID_URL =
  "https://play.google.com/store/apps/details?id=com.biso.no";

const byName = (a: string, b: string) =>
  a.localeCompare(b, "nb", { numeric: true });

/**
 * Emails a check-in helper their invite (plan K2), as scanner invites are
 * sent. Never throws: an unconfigured relay or a failed send returns false,
 * so the saved grant is kept and the tab can say so.
 */
export async function sendCheckinInvite(input: {
  buses: ReadonlyMap<string, CheckinBus>;
  event: BigEventRow;
  grant: BigEventCheckinGrantRow;
  inviterName: string;
}): Promise<boolean> {
  const { buses, event, grant } = input;
  if (!isSmtpConfigured()) {
    return false;
  }
  const named = (grant.bus_ids ?? []).flatMap((id) => {
    const bus = buses.get(id);
    return bus ? [bus.name] : [];
  });
  const email = buildCheckinInviteEmail({
    androidUrl: process.env.BISO_APP_ANDROID_URL?.trim() || DEFAULT_ANDROID_URL,
    busNames: named.length > 0 ? named.sort(byName) : null,
    email: grant.email,
    eventNameEn: event.name_en,
    eventNameNo: event.name_no,
    expiresAt: new Date(grantEndsAt(grant, event)),
    inviterName: input.inviterName,
    iosUrl: process.env.BISO_APP_IOS_URL?.trim() || null,
  });
  try {
    await sendEmail({ ...email, to: grant.email });
    return true;
  } catch (error) {
    console.error(
      `[big-events] The check-in invite for grant ${grant.$id} could not be sent:`,
      error
    );
    return false;
  }
}
