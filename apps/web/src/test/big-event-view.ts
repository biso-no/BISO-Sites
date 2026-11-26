import type { PhaseInfo } from "@repo/shared/big-events/view/phase";
import type {
  ProgrammeItemView,
  ProgrammeMoment,
} from "@repo/shared/big-events/view/programme";
import type { ParticipantView } from "@repo/shared/big-events/view/types";

/**
 * One participant's Winter Games, as `loadMyView` returns it, for the trip
 * page and screen tests. Times are UTC; Oslo is UTC+1 in January.
 */
const BREAKFAST: ProgrammeItemView = {
  endsAt: null,
  id: "p-breakfast",
  note: null,
  place: "Main restaurant",
  startsAt: "2027-01-25T07:00:00.000Z",
  title: "Breakfast",
};
const SLALOM: ProgrammeItemView = {
  endsAt: "2027-01-25T15:00:00.000Z",
  id: "p-slalom",
  note: "Helmets on",
  place: "The slope by lift 3",
  startsAt: "2027-01-25T13:00:00.000Z",
  title: "Slalom competition",
};
const DINNER: ProgrammeItemView = {
  endsAt: null,
  id: "p-dinner",
  note: null,
  place: "Main restaurant",
  startsAt: "2027-01-25T17:30:00.000Z",
  title: "Dinner",
};
const CHECK_OUT: ProgrammeItemView = {
  endsAt: null,
  id: "p-checkout",
  note: null,
  place: "Reception",
  startsAt: "2027-01-27T10:00:00.000Z",
  title: "Check out, keys to reception",
};

const MOMENTS: Record<keyof typeof PHASES, ProgrammeMoment> = {
  after: { next: null, now: null, today: [] },
  before: { next: BREAKFAST, now: null, today: [] },
  // Monday 25 January, 15:20 in Oslo.
  during: { next: DINNER, now: SLALOM, today: [BREAKFAST, SLALOM, DINNER] },
  going_home: { next: null, now: CHECK_OUT, today: [CHECK_OUT] },
};

export const PHASES: Record<
  "before" | "during" | "going_home" | "after",
  PhaseInfo
> = {
  after: { day: null, days: 4, daysToGo: null, phase: "after" },
  before: { day: null, days: 4, daysToGo: 10, phase: "before" },
  during: { day: 2, days: 4, daysToGo: null, phase: "during" },
  going_home: { day: 4, days: 4, daysToGo: null, phase: "going_home" },
};

/** The same view for a big event without travel, such as buddy week. */
export function noTravel(view: ParticipantView): ParticipantView {
  return {
    ...view,
    buses: { home: null, out: null, published: false },
    event: { ...view.event, name: "Buddy Week 2027", travel: false },
  };
}

export function tripView(
  phase: keyof typeof PHASES,
  overrides: Partial<ParticipantView> = {}
): ParticipantView {
  return {
    buses: {
      home: {
        arrivalNote: "Arrives at BI Nydalen around 15:30",
        contactName: "Kari Nordmann",
        contactPhone: "+47 900 00 000",
        departsAt: "2027-01-27T11:00:00.000Z",
        mapsUrl: null,
        meetingPoint: "The hotel's main entrance",
        name: "Bus 2",
      },
      out: {
        arrivalNote: null,
        contactName: "Kari Nordmann",
        contactPhone: "+47 900 00 000",
        departsAt: "2027-01-24T13:00:00.000Z",
        mapsUrl: "https://maps.example.com/nydalen",
        meetingPoint: "BI Nydalen, main entrance",
        name: "Bus 2",
      },
      published: true,
    },
    checklist: [
      {
        auto: "ticket",
        done: true,
        id: "auto-ticket",
        text: "Ticket connected to the app",
      },
      {
        auto: "membership",
        done: false,
        id: "auto-membership",
        text: "Membership valid",
      },
      {
        auto: null,
        done: null,
        id: "c-pack",
        text: "Pack ski clothes, ID, charger",
      },
    ],
    contacts: [
      {
        email: "trip@biso.no",
        emergency: false,
        id: "k-trip",
        name: "Trip desk",
        phone: null,
        role: "Questions before the trip",
      },
      {
        email: null,
        emergency: true,
        id: "k-duty",
        name: "Ola Vakt",
        phone: "+47 911 11 111",
        role: "On call day and night",
      },
    ],
    event: {
      endsAt: "2027-01-27T15:00:00.000Z",
      heroImageUrl: null,
      name: "Winter Games 2027",
      placeAddress: null,
      placeName: "Storefjell",
      slug: "winter-games-2027",
      startsAt: "2027-01-24T12:00:00.000Z",
      travel: true,
    },
    groups: [
      { kind: "buddy", members: ["Ingrid Berg", "Sander Lie"], name: "Fox" },
      { kind: "team", members: [], name: "Red team" },
    ],
    info: [
      {
        html: "<p>Bring <strong>wool</strong> and a helmet.</p>",
        id: "i-pack",
        title: "Packing list",
      },
    ],
    links: [
      {
        id: "l-feedback",
        label: "Give feedback",
        url: "https://forms.example.com/wg",
      },
    ],
    me: { connected: true, firstName: "Sander", membershipValid: false },
    moment: MOMENTS[phase],
    phase: PHASES[phase],
    programme: [BREAKFAST, SLALOM, DINNER, CHECK_OUT],
    room: {
      name: "4-person room",
      number: phase === "before" ? null : "214",
      roommates: ["Ingrid Berg", "Ola Hansen", "Sander Lie"],
    },
    updates: [
      {
        automatic: false,
        body: "Afterski moves indoors because of the wind.\nSame time, the hall by reception.",
        id: "u-wind",
        important: true,
        pinned: true,
        sentAt: "2027-01-25T14:08:00.000Z",
        title: "Afterski moved indoors",
      },
      {
        automatic: false,
        body: "Ski rental orders close Friday at 23:59.\nOrder at <the desk>.",
        id: "u-rental",
        important: false,
        pinned: false,
        sentAt: "2027-01-20T09:00:00.000Z",
        title: "Ski rental",
      },
    ],
    ...overrides,
  };
}
