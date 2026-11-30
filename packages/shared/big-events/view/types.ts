import type { PhaseInfo } from "./phase";
import type { ProgrammeItemView, ProgrammeMoment } from "./programme";

export interface BusView {
  arrivalNote: string | null;
  contactName: string | null;
  contactPhone: string | null;
  departsAt: string | null;
  mapsUrl: string | null;
  meetingPoint: string | null;
  name: string;
}

export interface ParticipantView {
  buses: { out: BusView | null; home: BusView | null; published: boolean };
  checklist: {
    id: string;
    text: string;
    auto: "ticket" | "membership" | null;
    done: boolean | null;
  }[];
  contacts: {
    id: string;
    name: string;
    role: string | null;
    phone: string | null;
    email: string | null;
    emergency: boolean;
  }[];
  event: {
    slug: string;
    name: string;
    placeName: string | null;
    placeAddress: string | null;
    startsAt: string;
    endsAt: string;
    heroImageUrl: string | null;
    /**
     * Whether the big event has travel (`travel_enabled`). Without it the
     * screens use neutral words, "event" rather than "trip" (ruling R25).
     */
    travel: boolean;
  };
  /** Members are listed only for buddy groups (C5). */
  groups: {
    kind: "buddy" | "team" | "other";
    name: string;
    members: string[];
  }[];
  info: { id: string; title: string; html: string }[];
  links: { id: string; label: string; url: string }[];
  me: {
    firstName: string;
    connected: boolean;
    membershipValid: boolean | null;
  };
  moment: ProgrammeMoment;
  phase: PhaseInfo;
  programme: ProgrammeItemView[];
  room: { name: string; number: string | null; roommates: string[] } | null;
  updates: {
    id: string;
    title: string;
    body: string;
    important: boolean;
    pinned: boolean;
    sentAt: string;
    automatic: boolean;
  }[];
}

/** Own language, else the other, else an empty string. */
export function pickText(
  no: string | null,
  en: string | null,
  locale: "no" | "en"
): string {
  const [own, other] = locale === "no" ? [no, en] : [en, no];
  if (own?.trim()) {
    return own;
  }
  return other?.trim() ? other : "";
}
