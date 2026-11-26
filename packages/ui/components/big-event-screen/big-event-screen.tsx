import type { ParticipantView } from "@repo/shared/big-events/view/types";
import { Smartphone } from "lucide-react";
import type { ReactNode } from "react";
import {
  BusCard,
  ChecklistCard,
  GroupsCard,
  Hero,
  RoomCard,
  UpdateCard,
} from "./cards";
import type { BigEventScreenCopy } from "./copy";
import type { ScreenLocale } from "./format";
import { NowNextCard, TodayCard } from "./moment";
import { primaryLink, type ScreenContext, type Update } from "./parts";
import {
  ContactsSection,
  InfoSection,
  LinksSection,
  ProgrammeSection,
  UpdatesSection,
} from "./sections";

export type { BigEventScreenCopy } from "./copy";

export interface BigEventScreenProps {
  /**
   * "Open in the app" with the store buttons under it, shown only when given
   * (the web decides, C10). The stores come with the link, so a phone
   * without the app still has a way forward (ruling R26).
   */
  app?: { link: string; stores: ReactNode } | null;
  copy: BigEventScreenCopy;
  locale: ScreenLocale;
  view: ParticipantView;
}

interface PhaseProps {
  ctx: ScreenContext;
  pinned: Update[];
  rest: Update[];
  view: ParticipantView;
}

/**
 * Important updates stay pinned on top until the big event ends or the
 * organizer unpins them (spec D6); after the trip nothing is pinned.
 */
function splitUpdates(view: ParticipantView): [Update[], Update[]] {
  const pinsShow =
    view.phase.phase !== "after" && view.phase.phase !== "hidden";
  const isPinned = (update: Update) =>
    pinsShow && update.important && update.pinned;
  return [
    view.updates.filter(isPinned),
    view.updates.filter((update) => !isPinned(update)),
  ];
}

function Pinned({ ctx, pinned }: Pick<PhaseProps, "ctx" | "pinned">) {
  return pinned.map((update) => (
    <UpdateCard
      ctx={ctx}
      key={update.id}
      label={ctx.copy.important}
      update={update}
    />
  ));
}

/** The info, contacts and links every phase before the end offers. */
function Reference({ ctx, view }: Pick<PhaseProps, "ctx" | "view">) {
  return (
    <>
      <InfoSection ctx={ctx} pages={view.info} />
      <ContactsSection contacts={view.contacts} ctx={ctx} />
      <LinksSection ctx={ctx} links={view.links} />
    </>
  );
}

/** Before: my bus out, room, latest update, checklist, then the rest. */
function Before({ ctx, pinned, rest, view }: PhaseProps) {
  const [latest, ...earlier] = rest;
  const { buses, room } = view;
  return (
    <>
      <Pinned ctx={ctx} pinned={pinned} />
      {buses.out ? (
        <BusCard bus={buses.out} ctx={ctx} label={ctx.copy.busOut} />
      ) : null}
      {room ? <RoomCard ctx={ctx} room={room} /> : null}
      <GroupsCard ctx={ctx} groups={view.groups} />
      {latest ? (
        <UpdateCard ctx={ctx} label={ctx.copy.latestUpdate} update={latest} />
      ) : null}
      <ChecklistCard ctx={ctx} items={view.checklist} />
      {buses.home ? (
        <BusCard bus={buses.home} ctx={ctx} label={ctx.copy.busHome} />
      ) : null}
      <ProgrammeSection ctx={ctx} items={view.programme} />
      <UpdatesSection
        ctx={ctx}
        title={ctx.copy.earlierUpdates}
        updates={earlier}
      />
      <Reference ctx={ctx} view={view} />
    </>
  );
}

/** During: Important on top, Now / Next, today, my room, then the rest. */
function During({ ctx, pinned, rest, view }: PhaseProps) {
  const { buses, room } = view;
  return (
    <>
      <Pinned ctx={ctx} pinned={pinned} />
      <NowNextCard ctx={ctx} moment={view.moment} />
      <TodayCard ctx={ctx} moment={view.moment} />
      {room ? <RoomCard ctx={ctx} room={room} /> : null}
      <GroupsCard ctx={ctx} groups={view.groups} />
      {buses.home ? (
        <BusCard bus={buses.home} ctx={ctx} label={ctx.copy.busHome} />
      ) : null}
      <ProgrammeSection ctx={ctx} items={view.programme} />
      <UpdatesSection ctx={ctx} title={ctx.copy.updates} updates={rest} />
      <Reference ctx={ctx} view={view} />
    </>
  );
}

/** Going home: my bus home first, today, updates. */
function GoingHome({ ctx, pinned, rest, view }: PhaseProps) {
  return (
    <>
      {view.buses.home ? (
        <BusCard
          bus={view.buses.home}
          ctx={ctx}
          emphasis
          label={ctx.copy.busHome}
        />
      ) : null}
      <Pinned ctx={ctx} pinned={pinned} />
      <TodayCard ctx={ctx} moment={view.moment} />
      <UpdatesSection ctx={ctx} title={ctx.copy.updates} updates={rest} />
      <ContactsSection contacts={view.contacts} ctx={ctx} />
      <LinksSection ctx={ctx} links={view.links} />
    </>
  );
}

function PhaseBody(props: PhaseProps) {
  switch (props.view.phase.phase) {
    case "before":
      return <Before {...props} />;
    case "during":
      return <During {...props} />;
    case "going_home":
      return <GoingHome {...props} />;
    case "after":
      // Thanks (in the hero) and the links, e.g. a feedback form.
      return <LinksSection ctx={props.ctx} links={props.view.links} />;
    default:
      return null;
  }
}

/**
 * One participant's big event screen (spec D8), as the web trip page and the
 * admin preview show it. Presentational only: the view comes from
 * `loadMyView` / `loadParticipantView`, the words from `copy`.
 */
export function BigEventScreen({
  app = null,
  copy,
  locale,
  view,
}: BigEventScreenProps) {
  const ctx: ScreenContext = { copy, locale };
  const [pinned, rest] = splitUpdates(view);
  return (
    <div className="flex flex-col gap-3 text-ink" data-phase={view.phase.phase}>
      <Hero ctx={ctx} view={view} />
      {app ? (
        <>
          <a className={primaryLink} href={app.link}>
            <Smartphone aria-hidden="true" className="size-4" />
            {copy.openInApp}
          </a>
          {app.stores}
        </>
      ) : null}
      <PhaseBody ctx={ctx} pinned={pinned} rest={rest} view={view} />
    </div>
  );
}
