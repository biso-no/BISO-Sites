import { notFound } from "next/navigation";
import { requireNavAccess } from "@/lib/authorization";
import {
  getCheckinBoard,
  listCheckinGrants,
} from "../../../_actions/big-event-checkin";
import { getBigEvent } from "../../../_actions/big-events";
import { defaultBoardLeg } from "./_components/checkin-text";
import { HelpersSection } from "./_components/helpers-section";
import { LiveBoard } from "./_components/live-board";

interface BigEventCheckinPageProps {
  params: Promise<{ id: string }>;
}

/**
 * The Check-in tab (plan K7): who may check people in on the buses, and
 * the live board. Everything comes from the actions, which already limit
 * campus admins to their own campuses' buses (D2, rulings R10 and R11).
 */
export default async function BigEventCheckinPage({
  params,
}: BigEventCheckinPageProps) {
  await requireNavAccess("portal.bigEvents");
  const { id } = await params;
  const found = await getBigEvent(id);
  if (!found) {
    notFound();
  }
  const [grants, board] = await Promise.all([
    listCheckinGrants(id),
    getCheckinBoard(id),
  ]);
  if (!(grants.ok && board.ok)) {
    notFound();
  }
  const now = new Date();

  return (
    <div className="grid items-start gap-10 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <HelpersSection bigEventId={found.event.$id} initial={grants} />
      {/* On phones the board comes first: what organizers need on the day. */}
      <div className="order-first min-w-0 xl:order-none">
        <LiveBoard
          bigEventId={found.event.$id}
          buses={board.buses}
          initialLeg={defaultBoardLeg(
            board.buses.map((bus) => bus.departsAt.home),
            found.event.ends_at,
            now
          )}
          loadedAt={now.toISOString()}
        />
      </div>
    </div>
  );
}
