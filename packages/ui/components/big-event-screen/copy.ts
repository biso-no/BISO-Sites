/**
 * Every word the big event screen shows, in one language. A plain object so
 * the screen needs no i18n library: the web and the admin preview each build
 * it from their own `bigEvents.screen.*` messages with `screenCopyFrom`.
 */
export interface BigEventScreenCopy {
  /** The hero line after the trip: "Thanks for coming!". */
  after: string;
  /** "Bus contact: Kari Nordmann". */
  busContact: (name: string) => string;
  busHome: string;
  busOut: string;
  checklist: string;
  /** Screen-reader state of an automatic checklist item. */
  checklistDone: string;
  checklistNotDone: string;
  contacts: string;
  /** "Day 2 of 3". */
  dayOf: (day: number, days: number) => string;
  /** "10 days to go"; 0 is "Starts today". */
  daysToGo: (days: number) => string;
  /** "Leaves Fri 24 Jan, 14:00". */
  departs: (time: string) => string;
  earlierUpdates: string;
  emergency: string;
  goingHome: string;
  groupKind: Record<"buddy" | "team" | "other", string>;
  groups: string;
  important: string;
  info: string;
  latestUpdate: string;
  links: string;
  map: string;
  /** "Meet at BI Nydalen, main entrance". */
  meetingPoint: (place: string) => string;
  /** Screen-reader note on a link that opens a new tab. */
  newTab: string;
  next: string;
  now: string;
  openInApp: string;
  /** Shown only past the 7 days after the end (the admin preview's slider). */
  over: string;
  /** `over` for a big event without travel: "This event is over" (R25). */
  overEvent: string;
  programme: string;
  room: string;
  /** "With Ola, Ingrid and Sander". */
  roommates: (names: string) => string;
  /** "Room 214". */
  roomNumber: (number: string) => string;
  roomNumberLater: string;
  today: string;
  /** "until 16:00", after the place. */
  until: (time: string) => string;
  updates: string;
}

/** A next-intl `t` scoped to `bigEvents.screen`, or anything shaped like it. */
export type ScreenTranslate = (
  key: string,
  values?: Record<string, string | number>
) => string;

/** The screen's copy from `bigEvents.screen.*`. */
export function screenCopyFrom(t: ScreenTranslate): BigEventScreenCopy {
  return {
    after: t("after"),
    busContact: (name) => t("busContact", { name }),
    busHome: t("busHome"),
    busOut: t("busOut"),
    checklist: t("checklist"),
    checklistDone: t("checklistDone"),
    checklistNotDone: t("checklistNotDone"),
    contacts: t("contacts"),
    dayOf: (day, days) => t("dayOf", { day, days }),
    daysToGo: (count) => t("daysToGo", { count }),
    departs: (time) => t("departs", { time }),
    earlierUpdates: t("earlierUpdates"),
    emergency: t("emergency"),
    goingHome: t("goingHome"),
    groupKind: {
      buddy: t("groupKinds.buddy"),
      other: t("groupKinds.other"),
      team: t("groupKinds.team"),
    },
    groups: t("groups"),
    important: t("important"),
    info: t("info"),
    latestUpdate: t("latestUpdate"),
    links: t("links"),
    map: t("map"),
    meetingPoint: (place) => t("meetingPoint", { place }),
    newTab: t("newTab"),
    next: t("next"),
    now: t("now"),
    openInApp: t("openInApp"),
    over: t("over"),
    overEvent: t("overEvent"),
    programme: t("programme"),
    room: t("room"),
    roommates: (names) => t("roommates", { names }),
    roomNumber: (number) => t("roomNumber", { number }),
    roomNumberLater: t("roomNumberLater"),
    today: t("today"),
    until: (time) => t("until", { time }),
    updates: t("updates"),
  };
}
