import type { TablesDB } from "@repo/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BIG_EVENT_TABLES } from "../tables";
import type { BigEventParticipantRow, BigEventRow } from "../types";

vi.mock("server-only", () => ({}));
const { listMyBigEvents, loadMyView, loadParticipantView } = await import(
  "./load"
);

// ── In-memory Appwrite fake ───────────────────────────────────────────────────

type Row = Record<string, unknown> & { $id: string };
interface ParsedQuery {
  attribute?: string;
  method: string;
  values?: unknown[];
}

const E = BIG_EVENT_TABLES.events;
const P = BIG_EVENT_TABLES.participants;
const G = BIG_EVENT_TABLES.groups;
const GM = BIG_EVENT_TABLES.groupMembers;
const M = BIG_EVENT_TABLES.messages;
const R = BIG_EVENT_TABLES.messageRecipients;
const C = BIG_EVENT_TABLES.content;
const SEEDED = "2027-01-01T12:00:00.000Z";

function matches(row: Row, query: ParsedQuery): boolean {
  const value = query.attribute ? row[query.attribute] : undefined;
  switch (query.method) {
    case "equal":
      return (query.values ?? []).includes(value);
    case "isNull":
      return value === null || value === undefined;
    case "limit":
    case "cursorAfter":
    case "select":
      return true;
    default:
      throw new Error(`fake db: unsupported query ${query.method}`);
  }
}

/** Only the selected columns come back, as Appwrite does. */
function project(row: Row, select: ParsedQuery | undefined): Row {
  if (!select) {
    return row;
  }
  const keys = (select.values ?? []) as string[];
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => key === "$id" || keys.includes(key))
  ) as Row;
}

class FakeDb {
  readonly tables = new Map<string, Map<string, Row>>();

  table(name: string): Map<string, Row> {
    let table = this.tables.get(name);
    if (!table) {
      table = new Map();
      this.tables.set(name, table);
    }
    return table;
  }

  seed(name: string, row: Row): void {
    this.table(name).set(row.$id, {
      $createdAt: SEEDED,
      $updatedAt: SEEDED,
      ...row,
    });
  }

  update(name: string, id: string, data: Record<string, unknown>): void {
    Object.assign(this.table(name).get(id) ?? {}, data);
  }

  getRow<T>(_db: string, table: string, id: string): Promise<T> {
    const row = this.table(table).get(id);
    return row
      ? Promise.resolve(structuredClone(row) as unknown as T)
      : Promise.reject(
          Object.assign(new Error("Row not found"), { code: 404 })
        );
  }

  listRows<T>(
    _db: string,
    table: string,
    queries: string[] = []
  ): Promise<{ rows: T[]; total: number }> {
    const parsed = queries.map((q) => JSON.parse(q) as ParsedQuery);
    if (parsed.some((q) => (q.values?.length ?? 0) > 100)) {
      return Promise.reject(new Error("Query values limit exceeded"));
    }
    let rows = [...this.table(table).values()].filter((row) =>
      parsed.every((q) => matches(row, q))
    );
    const total = rows.length;
    const cursor = parsed.find((q) => q.method === "cursorAfter");
    if (cursor) {
      const index = rows.findIndex((row) => row.$id === cursor.values?.[0]);
      rows = rows.slice(index + 1);
    }
    const limit = parsed.find((q) => q.method === "limit");
    const select = parsed.find((q) => q.method === "select");
    rows = rows
      .slice(0, (limit?.values?.[0] as number | undefined) ?? 25)
      .map((row) => project(row, select));
    return Promise.resolve({
      rows: structuredClone(rows) as unknown as T[],
      total,
    });
  }
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const START = "2027-01-24T08:00:00.000Z";
const END = "2027-01-27T15:00:00.000Z";
const BEFORE = new Date("2027-01-20T12:00:00.000Z");
const DURING = new Date("2027-01-24T10:00:00.000Z");
const HOME_DAY = new Date("2027-01-27T09:00:00.000Z");

let db: FakeDb;
const asDb = () => db as unknown as TablesDB;

function event(id: string, extra: Partial<Row> = {}): void {
  db.seed(E, {
    $id: id,
    bus_lists_published_at: "2027-01-10T12:00:00.000Z",
    campus_id: "1",
    checklist_membership: null,
    checklist_ticket: null,
    ends_at: END,
    hero_image_url: "https://cdn.example/hero.jpg",
    name_en: "Winter Games",
    name_no: "Vinterlekene",
    place_address: "Hafjell 1, Øyer",
    place_name: "Hafjell",
    slug: "winter-games",
    starts_at: START,
    status: "published",
    travel_enabled: true,
    ...extra,
  });
}

/** Everyone else's contact details, which must never reach my view. */
const OTHERS = [
  ["p-room", "Rolf", "Romkamerat", "1", "+4792000001"],
  ["p-buddy", "Bodil", "Buddyvenn", "1", "+4792000002"],
  ["p-team", "Teodor", "Teamsen", "1", "+4792000003"],
  ["p-other", "Otto", "Annengruppe", "1", "+4792000004"],
  ["p-bus", "Bernt", "Bussmate", "1", "+4792000005"],
  ["p-bergen", "Berit", "Bergensen", "2", "+4792000006"],
] as const;

function person(
  id: string,
  first: string,
  last: string,
  extra: Partial<Row> = {}
): void {
  db.seed(P, {
    $id: id,
    big_event_id: "be1",
    campus_id: "1",
    first_name: first,
    last_name: last,
    membership_valid: true,
    phone: null,
    ticket_category: `Category ${last}`,
    ticket_email: `${first.toLowerCase()}@mail.example`,
    ticket_ref: `REF-${last.toUpperCase()}`,
    user_id: `u-${id}`,
    ...extra,
  });
}

function group(id: string, kind: string, name: string, extra: Partial<Row>) {
  db.seed(G, {
    $id: id,
    big_event_id: "be1",
    campus_id: "1",
    contact_name: null,
    contact_phone: null,
    home_arrival_note: null,
    home_departs_at: null,
    home_maps_url: null,
    home_meeting_point: null,
    kind,
    name,
    out_departs_at: null,
    out_maps_url: null,
    out_meeting_point: null,
    room_number: null,
    ...extra,
  });
}

function member(
  participantId: string,
  groupId: string,
  leg: "out" | "home" | null
) {
  db.seed(GM, {
    $id: `m-${participantId}-${groupId}-${leg ?? "x"}`,
    big_event_id: "be1",
    group_id: groupId,
    leg,
    participant_id: participantId,
  });
}

function message(id: string, extra: Partial<Row>, to: [string, unknown][]) {
  db.seed(M, {
    $id: id,
    big_event_id: "be1",
    body_en: null,
    body_no: null,
    important: false,
    kind: "manual",
    pinned: false,
    sent_at: "2027-01-15T12:00:00.000Z",
    status: "sent",
    title_en: null,
    title_no: null,
    ...extra,
  });
  for (const [participantId, vars] of to) {
    db.seed(R, {
      $id: `r-${id}-${participantId}`,
      big_event_id: "be1",
      message_id: id,
      participant_id: participantId,
      vars: vars === null ? null : JSON.stringify(vars),
    });
  }
}

function content(id: string, kind: string, extra: Partial<Row>) {
  db.seed(C, {
    $id: id,
    big_event_id: "be1",
    body_en: null,
    body_no: null,
    email: null,
    emergency: false,
    ends_at: null,
    kind,
    name: null,
    note_en: null,
    note_no: null,
    phone: null,
    place_en: null,
    place_no: null,
    sort: 0,
    starts_at: null,
    title_en: null,
    title_no: null,
    url: null,
    ...extra,
  });
}

const MY_VARS = {
  en: { bus: "Bus 1", first_name: "Kari" },
  no: { bus: "Buss 1", first_name: "Kari" },
};

function seedWorld(): void {
  event("be1");
  person("p-me", "Kari", "Nordmann", {
    phone: "+4791000001",
    ticket_email: "kari@mail.example",
    user_id: "u-me",
  });
  for (const [id, first, last, campus, phone] of OTHERS) {
    person(id, first, last, { campus_id: campus, phone });
  }

  group("g-bus1", "bus", "Bus 1", {
    contact_name: "Bjørn Bussvert",
    contact_phone: "+4790000999",
    home_arrival_note: "Back around 15:00",
    home_departs_at: "2027-01-27T10:00:00.000Z",
    home_maps_url: "https://maps.example/hotel",
    home_meeting_point: "Hotel lobby",
    out_departs_at: "2027-01-24T07:00:00.000Z",
    out_maps_url: "https://maps.example/nydalen",
    out_meeting_point: "Nydalen T",
  });
  group("g-bus2", "bus", "Bus 2", {
    out_departs_at: "2027-01-24T07:30:00.000Z",
    out_maps_url: "javascript:alert(1)",
    out_meeting_point: "Majorstuen",
  });
  group("g-bus-bergen", "bus", "Bergen bus", {
    campus_id: "2",
    home_departs_at: "2027-01-27T11:00:00.000Z",
    out_departs_at: "2027-01-24T06:00:00.000Z",
  });
  group("g-room", "room", "Hytte 4", { room_number: "412" });
  group("g-room9", "room", "Hytte 9", {});
  group("g-buddy", "buddy", "Fjellgeitene", {});
  group("g-team", "team", "Lag Rød", {});
  group("g-other", "other", "Fotografer", {});

  member("p-me", "g-bus1", "out");
  member("p-me", "g-bus1", "home");
  member("p-me", "g-room", null);
  member("p-me", "g-buddy", null);
  member("p-me", "g-team", null);
  member("p-me", "g-other", null);
  member("p-room", "g-room", null);
  member("p-room", "g-bus1", "out");
  member("p-buddy", "g-buddy", null);
  member("p-team", "g-team", null);
  member("p-other", "g-other", null);
  member("p-bus", "g-bus1", "out");
  member("p-bus", "g-bus1", "home");
  member("p-bus", "g-room9", null);
  member("p-bergen", "g-bus-bergen", "out");

  message(
    "msg-1",
    {
      body_en: "Your bus: {bus}.",
      body_no: "Bussen din: {buss}.",
      sent_at: "2027-01-15T12:00:00.000Z",
      title_en: "Welcome, {first name}!",
      title_no: "Velkommen, {fornavn}!",
    },
    [["p-me", MY_VARS]]
  );
  message(
    "msg-2",
    {
      body_en: "Hi {first name}! You're on {bus}.",
      body_no: "Hei {fornavn}! Du skal med {buss}.",
      kind: "bus_assigned",
      sent_at: "2027-01-18T12:00:00.000Z",
      title_en: "Your bus",
      title_no: "Bussen din",
    },
    [["p-me", MY_VARS]]
  );
  message("msg-3", { status: "scheduled", title_en: "Not yet sent" }, [
    ["p-me", MY_VARS],
  ]);
  message("msg-4", { title_en: "Only for Rolf {first name}" }, [
    ["p-room", { en: { first_name: "Rolf" }, no: { first_name: "Rolf" } }],
  ]);
  message(
    "msg-5",
    {
      body_no: "Avgang {avgang}",
      sent_at: "2027-01-19T12:00:00.000Z",
      title_no: "Kun norsk: {buss}",
    },
    [
      [
        "p-me",
        {
          en: { bus: "Bus 1 (en)", departure: "Sun 24 Jan, 08:00" },
          no: { bus: "Buss 1 (no)", departure: "søn. 24. jan. kl. 08:00" },
        },
      ],
    ]
  );

  content("c-prog-2", "programme", {
    place_en: "Café",
    place_no: "Kafé",
    starts_at: "2027-01-24T12:00:00.000Z",
    title_en: "Lunch",
    title_no: "Lunsj",
  });
  content("c-prog-1", "programme", {
    ends_at: "2027-01-24T11:00:00.000Z",
    note_en: "Bring skis",
    starts_at: "2027-01-24T09:00:00.000Z",
    title_en: "Skiing",
    title_no: "Skikjøring",
  });
  content("c-check-1", "checklist", {
    sort: 1,
    title_en: "Order ski rental",
    title_no: "Bestill skileie",
  });
  content("c-check-0", "checklist", {
    sort: 0,
    title_en: "Pack ski clothes",
    title_no: "Pakk skiklær",
  });
  content("c-info-1", "info", {
    body_en:
      '<p onclick="x()">Map</p><script>alert(1)</script><img src="http://cdn.example/map.png" alt="m" />',
    title_en: "Venue map",
  });
  content("c-contact-1", "contact", {
    email: "anne@biso.example",
    emergency: true,
    name: "Anne Arrangør",
    phone: "+4795555555",
    title_en: "Head organizer",
    title_no: "Hovedansvarlig",
  });
  content("c-link-1", "link", {
    title_en: "Feedback",
    url: "https://forms.example/f",
  });
  content("c-link-bad", "link", {
    sort: 1,
    title_en: "Bad",
    url: "javascript:alert(1)",
  });
  content("c-other-event", "info", {
    big_event_id: "be2",
    body_en: "<p>Other</p>",
    title_en: "Other event",
  });
}

const me = () => db.getRow<BigEventParticipantRow>("app", P, "p-me");
const be1 = () => db.getRow<BigEventRow>("app", E, "be1");

async function myView(locale: "no" | "en" = "en", now = DURING) {
  return loadParticipantView({
    db: asDb(),
    event: await be1(),
    locale,
    now,
    participant: await me(),
  });
}

beforeEach(() => {
  db = new FakeDb();
  seedWorld();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("loadParticipantView", () => {
  it("builds the event, programme, contacts and links in my language", async () => {
    const view = await myView("en");
    expect(view.event).toEqual({
      endsAt: END,
      heroImageUrl: "https://cdn.example/hero.jpg",
      name: "Winter Games",
      placeAddress: "Hafjell 1, Øyer",
      placeName: "Hafjell",
      slug: "winter-games",
      startsAt: START,
      travel: true,
    });
    expect(view.phase).toEqual({
      day: 1,
      days: 4,
      daysToGo: null,
      phase: "during",
    });
    expect(view.me).toEqual({
      connected: true,
      firstName: "Kari",
      membershipValid: true,
    });
    expect(view.programme).toEqual([
      {
        endsAt: "2027-01-24T11:00:00.000Z",
        id: "c-prog-1",
        note: "Bring skis",
        place: null,
        startsAt: "2027-01-24T09:00:00.000Z",
        title: "Skiing",
      },
      {
        endsAt: null,
        id: "c-prog-2",
        note: null,
        place: "Café",
        startsAt: "2027-01-24T12:00:00.000Z",
        title: "Lunch",
      },
    ]);
    expect(view.moment.now?.id).toBe("c-prog-1");
    expect(view.moment.next?.id).toBe("c-prog-2");
    expect(view.moment.today.map((item) => item.id)).toEqual([
      "c-prog-1",
      "c-prog-2",
    ]);
    expect(view.contacts).toEqual([
      {
        email: "anne@biso.example",
        emergency: true,
        id: "c-contact-1",
        name: "Anne Arrangør",
        phone: "+4795555555",
        role: "Head organizer",
      },
    ]);
    expect(view.links).toEqual([
      { id: "c-link-1", label: "Feedback", url: "https://forms.example/f" },
    ]);

    const no = await myView("no");
    expect(no.event.name).toBe("Vinterlekene");
    expect(no.programme.map((item) => item.title)).toEqual([
      "Skikjøring",
      "Lunsj",
    ]);
    expect(no.contacts[0]?.role).toBe("Hovedansvarlig");
    // Only English written: the label falls back.
    expect(no.links[0]?.label).toBe("Feedback");
  });

  it("shows only published buses of my own campus", async () => {
    const bus1Out = {
      arrivalNote: null,
      contactName: "Bjørn Bussvert",
      contactPhone: "+4790000999",
      departsAt: "2027-01-24T07:00:00.000Z",
      mapsUrl: "https://maps.example/nydalen",
      meetingPoint: "Nydalen T",
      name: "Bus 1",
    };
    const bus1Home = {
      arrivalNote: "Back around 15:00",
      contactName: "Bjørn Bussvert",
      contactPhone: "+4790000999",
      departsAt: "2027-01-27T10:00:00.000Z",
      mapsUrl: "https://maps.example/hotel",
      meetingPoint: "Hotel lobby",
      name: "Bus 1",
    };
    expect((await myView()).buses).toEqual({
      home: bus1Home,
      out: bus1Out,
      published: true,
    });
    // My home bus's day is the going-home day.
    expect((await myView("en", HOME_DAY)).phase.phase).toBe("going_home");

    // A seat on another campus's bus is never shown.
    db.update(GM, "m-p-me-g-bus1-out", { group_id: "g-bus-bergen" });
    db.update(GM, "m-p-me-g-bus1-home", { group_id: "g-bus-bergen" });
    const otherCampus = await myView("en", HOME_DAY);
    expect(otherCampus.buses).toEqual({
      home: null,
      out: null,
      published: true,
    });
    expect(otherCampus.phase.phase).toBe("during");

    // An unsafe maps link is left out.
    db.update(GM, "m-p-me-g-bus1-out", { group_id: "g-bus2" });
    expect((await myView()).buses.out).toMatchObject({
      mapsUrl: null,
      name: "Bus 2",
    });

    db.update(GM, "m-p-me-g-bus1-home", { group_id: "g-bus1" });
    db.update(E, "be1", { bus_lists_published_at: null });
    const unpublished = await myView("en", HOME_DAY);
    expect(unpublished.buses).toEqual({
      home: null,
      out: null,
      published: false,
    });
    expect(unpublished.phase.phase).toBe("during");

    db.update(E, "be1", {
      bus_lists_published_at: "2027-01-10T12:00:00.000Z",
      travel_enabled: false,
    });
    expect((await myView()).buses).toEqual({
      home: null,
      out: null,
      published: false,
    });
  });

  it("says whether the big event has travel, for its wording (R25)", async () => {
    expect((await myView()).event.travel).toBe(true);
    db.update(E, "be1", { travel_enabled: false });
    expect((await myView()).event.travel).toBe(false);
    db.update(E, "be1", { travel_enabled: null });
    expect((await myView()).event.travel).toBe(false);
  });

  it("maps links are web links only", async () => {
    db.update(G, "g-bus1", {
      home_maps_url: "mailto:driver@mail.example",
      out_maps_url: "tel:+4790000000",
    });
    const { buses } = await myView();
    expect(buses.out?.mapsUrl).toBeNull();
    expect(buses.home?.mapsUrl).toBeNull();

    db.update(G, "g-bus1", {
      home_maps_url: "http://maps.example/hotel",
      out_maps_url: "https://maps.example/nydalen",
    });
    const web = (await myView()).buses;
    expect(web.out?.mapsUrl).toBe("https://maps.example/nydalen");
    expect(web.home?.mapsUrl).toBe("http://maps.example/hotel");
  });

  it("a participant and a bus without a campus still match", async () => {
    db.update(P, "p-me", { campus_id: null });
    expect((await myView()).buses).toMatchObject({ home: null, out: null });

    db.update(G, "g-bus1", { campus_id: null });
    expect((await myView()).buses).toMatchObject({
      home: { name: "Bus 1" },
      out: { name: "Bus 1" },
    });
  });

  it("room shows roommates' names, buddies show names, teams show no members", async () => {
    const view = await myView();
    expect(view.room).toEqual({
      name: "Hytte 4",
      number: "412",
      roommates: ["Rolf Romkamerat"],
    });
    expect(view.groups).toEqual([
      { kind: "buddy", members: ["Bodil Buddyvenn"], name: "Fjellgeitene" },
      { kind: "team", members: [], name: "Lag Rød" },
      { kind: "other", members: [], name: "Fotografer" },
    ]);

    // A place with a leg is a bus seat, never a room place (R6).
    member("p-bus", "g-room", "out");
    db.update(G, "g-room", { room_number: null });
    db.update(P, "p-room", { last_name: null });
    expect((await myView()).room).toEqual({
      name: "Hytte 4",
      number: null,
      roommates: ["Rolf"],
    });
  });

  it("names from campuses the viewer may not see are hidden (R21)", async () => {
    // A room and a buddy group can mix campuses.
    db.update(P, "p-room", { campus_id: "2" });
    const limited = async (locale: "no" | "en") =>
      loadParticipantView({
        db: asDb(),
        event: await be1(),
        locale,
        nameCampuses: ["1"],
        now: DURING,
        participant: await me(),
      });

    const en = await limited("en");
    expect(en.room?.roommates).toEqual(["Someone from another campus"]);
    expect(en.groups[0]).toEqual({
      kind: "buddy",
      members: ["Bodil Buddyvenn"],
      name: "Fjellgeitene",
    });
    expect(JSON.stringify(en)).not.toContain("Rolf");
    expect(JSON.stringify(en)).not.toContain("Romkamerat");
    expect((await limited("no")).room?.roommates).toEqual([
      "En fra en annen campus",
    ]);

    // People with no campus count as another campus.
    db.update(P, "p-buddy", { campus_id: null });
    expect((await limited("en")).groups[0]?.members).toEqual([
      "Someone from another campus",
    ]);

    // Without the filter (the students' own view) nothing changes.
    const own = await myView();
    expect(own.room?.roommates).toEqual(["Rolf Romkamerat"]);
    expect(own.groups[0]?.members).toEqual(["Bodil Buddyvenn"]);
  });

  it("the view never carries other participants' contact details", async () => {
    const views = [
      await myView("en", BEFORE),
      await myView("no", DURING),
      await myView("en", HOME_DAY),
    ];
    for (const view of views) {
      const json = JSON.stringify(view);
      for (const [id, first, last] of OTHERS) {
        const row = await db.getRow<BigEventParticipantRow>("app", P, id);
        for (const secret of [
          row.ticket_email,
          row.phone,
          row.ticket_ref,
          row.ticket_category,
          row.user_id,
          id,
        ]) {
          expect(json).not.toContain(secret);
        }
        const named = id === "p-room" || id === "p-buddy";
        expect(json.includes(first), first).toBe(named);
        expect(json.includes(last), last).toBe(named);
      }
      // Nor my own ticket details or account id.
      for (const secret of [
        "kari@mail.example",
        "+4791000001",
        "REF-NORDMANN",
        "u-me",
      ]) {
        expect(json).not.toContain(secret);
      }
      // The bus contact and organizer contacts are meant to be seen.
      expect(json).toContain("+4790000999");
      expect(json).toContain("+4795555555");
    }
  });

  it("updates are mine, sent, newest first, in my language with my details", async () => {
    const en = await myView("en", BEFORE);
    expect(en.updates).toEqual([
      {
        automatic: false,
        body: "Avgang søn. 24. jan. kl. 08:00",
        id: "msg-5",
        important: false,
        pinned: false,
        sentAt: "2027-01-19T12:00:00.000Z",
        title: "Kun norsk: Buss 1 (no)",
      },
      {
        automatic: true,
        body: "Hi Kari! You're on Bus 1.",
        id: "msg-2",
        important: false,
        pinned: false,
        sentAt: "2027-01-18T12:00:00.000Z",
        title: "Your bus",
      },
      {
        automatic: false,
        body: "Your bus: Bus 1.",
        id: "msg-1",
        important: false,
        pinned: false,
        sentAt: "2027-01-15T12:00:00.000Z",
        title: "Welcome, Kari!",
      },
    ]);
    const no = await myView("no", BEFORE);
    expect(no.updates.map((update) => update.title)).toEqual([
      "Kun norsk: Buss 1 (no)",
      "Bussen din",
      "Velkommen, Kari!",
    ]);

    // Unreadable details leave the placeholders out.
    db.update(R, "r-msg-1-p-me", { vars: "not json" });
    const unreadable = await myView("en", BEFORE);
    expect(unreadable.updates.at(-1)).toMatchObject({
      body: "Your bus.",
      title: "Welcome!",
    });

    // At most 50.
    for (let index = 0; index < 55; index += 1) {
      const day = String(1 + (index % 28)).padStart(2, "0");
      message(
        `msg-bulk-${index}`,
        {
          sent_at: `2026-12-${day}T10:${String(index).padStart(2, "0")}:00.000Z`,
          title_en: `Bulk ${index}`,
        },
        [["p-me", MY_VARS]]
      );
    }
    const many = await myView("en", BEFORE);
    expect(many.updates).toHaveLength(50);
    expect(many.updates[0]?.id).toBe("msg-5");
  });

  it("pinned important updates come first until the event ends", async () => {
    message(
      "msg-pinned",
      {
        important: true,
        pinned: true,
        sent_at: "2027-01-12T12:00:00.000Z",
        title_en: "Bring your passport",
      },
      [["p-me", MY_VARS]]
    );
    message(
      "msg-important",
      {
        important: true,
        sent_at: "2027-01-13T12:00:00.000Z",
        title_en: "Important, not pinned",
      },
      [["p-me", MY_VARS]]
    );
    message(
      "msg-pinned-only",
      { pinned: true, sent_at: "2027-01-14T12:00:00.000Z", title_en: "Pin" },
      [["p-me", MY_VARS]]
    );
    const ids = async (now: Date) =>
      (await myView("en", now)).updates.map((update) => update.id);

    expect(await ids(DURING)).toEqual([
      "msg-pinned",
      "msg-5",
      "msg-2",
      "msg-1",
      "msg-pinned-only",
      "msg-important",
    ]);
    expect((await ids(BEFORE))[0]).toBe("msg-pinned");
    const afterEnd = new Date(Date.parse(END) + 60_000);
    expect(await ids(afterEnd)).toEqual([
      "msg-5",
      "msg-2",
      "msg-1",
      "msg-pinned-only",
      "msg-important",
      "msg-pinned",
    ]);
  });

  it("checklist automatic items follow the switches and my data", async () => {
    expect((await myView("en")).checklist).toEqual([
      {
        auto: "ticket",
        done: true,
        id: "auto-ticket",
        text: "Ticket connected to the app",
      },
      {
        auto: "membership",
        done: true,
        id: "auto-membership",
        text: "Membership valid",
      },
      { auto: null, done: null, id: "c-check-0", text: "Pack ski clothes" },
      { auto: null, done: null, id: "c-check-1", text: "Order ski rental" },
    ]);
    expect((await myView("no")).checklist.map((item) => item.text)).toEqual([
      "Billett koblet til appen",
      "Gyldig medlemskap",
      "Pakk skiklær",
      "Bestill skileie",
    ]);

    const unlinked = await loadParticipantView({
      db: asDb(),
      event: await be1(),
      locale: "en",
      now: DURING,
      participant: { ...(await me()), membership_valid: null, user_id: null },
    });
    expect(unlinked.checklist.slice(0, 2).map((item) => item.done)).toEqual([
      false,
      false,
    ]);
    expect(unlinked.me).toEqual({
      connected: false,
      firstName: "Kari",
      membershipValid: null,
    });

    db.update(E, "be1", { checklist_ticket: false });
    expect((await myView()).checklist.map((item) => item.auto)).toEqual([
      "membership",
      null,
      null,
    ]);
    db.update(E, "be1", { checklist_membership: false });
    expect((await myView()).checklist.map((item) => item.auto)).toEqual([
      null,
      null,
    ]);
  });

  it("info html is sanitized", async () => {
    expect((await myView()).info).toEqual([
      { html: "<p>Map</p>", id: "c-info-1", title: "Venue map" },
    ]);
  });

  it("someone on Bus 2 sees that bus and no room", async () => {
    const preview = (busId: string, campusId: string | null = "1") =>
      be1().then((event) =>
        loadParticipantView({
          db: asDb(),
          event,
          locale: "en",
          now: DURING,
          participant: { busId, campusId, kind: "bus" },
        })
      );

    const bus2 = await preview("g-bus2");
    expect(bus2.buses).toEqual({
      home: null,
      out: {
        arrivalNote: null,
        contactName: null,
        contactPhone: null,
        departsAt: "2027-01-24T07:30:00.000Z",
        mapsUrl: null,
        meetingPoint: "Majorstuen",
        name: "Bus 2",
      },
      published: true,
    });
    expect(bus2.room).toBeNull();
    expect(bus2.groups).toEqual([]);
    expect(bus2.updates).toEqual([]);
    expect(bus2.me).toEqual({
      connected: false,
      firstName: "",
      membershipValid: null,
    });
    expect(bus2.checklist.slice(0, 2).map((item) => item.done)).toEqual([
      null,
      null,
    ]);
    const json = JSON.stringify(bus2);
    for (const name of ["Kari", ...OTHERS.map(([, first]) => first)]) {
      expect(json).not.toContain(name);
    }

    // A bus with a way home shows it both ways.
    const bus1 = await preview("g-bus1");
    expect(bus1.buses.out?.name).toBe("Bus 1");
    expect(bus1.buses.home).toMatchObject({
      departsAt: "2027-01-27T10:00:00.000Z",
      name: "Bus 1",
    });

    // Another campus's bus, a non-bus group or an unknown id shows nothing.
    for (const id of ["g-bus-bergen", "g-room", "nope"]) {
      expect((await preview(id)).buses.out).toBeNull();
    }
    expect((await preview("g-bus-bergen", "2")).buses.out?.name).toBe(
      "Bergen bus"
    );

    // A bus without a campus matches a preview without one.
    db.update(G, "g-bus2", { campus_id: null });
    expect((await preview("g-bus2", null)).buses.out?.name).toBe("Bus 2");
    expect((await preview("g-bus2", "1")).buses.out).toBeNull();

    // The preview follows the students' rule: no bus before the lists are
    // published, or with Travel off (ruling R9).
    const noBus = { home: null, out: null, published: false };
    db.update(E, "be1", { bus_lists_published_at: null });
    expect((await preview("g-bus1")).buses).toEqual(noBus);
    db.update(E, "be1", {
      bus_lists_published_at: "2027-01-10T12:00:00.000Z",
      travel_enabled: false,
    });
    expect((await preview("g-bus1")).buses).toEqual(noBus);
  });

  it("refuses a participant of another big event", async () => {
    await expect(
      loadParticipantView({
        db: asDb(),
        event: await be1(),
        locale: "en",
        now: DURING,
        participant: { ...(await me()), big_event_id: "be2" },
      })
    ).rejects.toThrow();
  });
});

describe("loadMyView", () => {
  it("a draft event is not found; a non-participant gets not_participant; over 7 days after the end is over", async () => {
    event("be2", { slug: "spring-trip", status: "draft" });
    event("be3", { slug: "old-trip", status: "archived" });
    person("p-me2", "Kari", "Nordmann", {
      big_event_id: "be2",
      user_id: "u-me",
    });
    person("p-me3", "Kari", "Nordmann", {
      big_event_id: "be3",
      user_id: "u-me",
    });
    const my = (slug: string, now = DURING, userId = "u-me") =>
      loadMyView({ db: asDb(), locale: "en", now, slug, userId });

    for (const slug of ["spring-trip", "old-trip", "nope"]) {
      expect(await my(slug)).toEqual({ status: "not_found" });
    }
    expect(await my("winter-games", DURING, "u-stranger")).toEqual({
      eventName: "Winter Games",
      status: "not_participant",
      travel: true,
    });
    expect(
      await loadMyView({
        db: asDb(),
        locale: "no",
        now: new Date(Date.parse(END) + 7 * 86_400_000 + 60_000),
        slug: "winter-games",
        userId: "u-me",
      })
    ).toEqual({ eventName: "Vinterlekene", status: "over", travel: true });
    event("be4", { slug: "buddy-week", travel_enabled: false });
    expect(await my("buddy-week", DURING, "u-stranger")).toEqual({
      eventName: "Winter Games",
      status: "not_participant",
      travel: false,
    });

    const lastDay = await my(
      "winter-games",
      new Date(Date.parse(END) + 7 * 86_400_000)
    );
    expect(lastDay.status).toBe("ok");
    const ok = await my("winter-games");
    expect(ok.status === "ok" && ok.view.me.firstName).toBe("Kari");
    const roommate = await my("winter-games", DURING, "u-p-room");
    expect(roommate.status === "ok" && roommate.view.me.firstName).toBe("Rolf");
  });
});

describe("listMyBigEvents", () => {
  it("lists my published big events that are not over, soonest first", async () => {
    event("be2", { slug: "spring-trip", status: "draft" });
    event("be4", {
      ends_at: "2026-12-01T12:00:00.000Z",
      slug: "autumn-trip",
      starts_at: "2026-11-28T12:00:00.000Z",
    });
    event("be5", {
      ends_at: "2027-02-03T12:00:00.000Z",
      name_en: null,
      name_no: "Fjelltur",
      slug: "mountain-trip",
      starts_at: "2027-02-01T08:00:00.000Z",
    });
    for (const id of ["be2", "be4", "be5"]) {
      person(`p-me-${id}`, "Kari", "Nordmann", {
        big_event_id: id,
        user_id: "u-me",
      });
    }

    expect(
      await listMyBigEvents({
        db: asDb(),
        locale: "en",
        now: HOME_DAY,
        userId: "u-me",
      })
    ).toEqual([
      {
        daysToGo: null,
        endsAt: END,
        name: "Winter Games",
        phase: "going_home",
        slug: "winter-games",
        startsAt: START,
      },
      {
        daysToGo: 5,
        endsAt: "2027-02-03T12:00:00.000Z",
        name: "Fjelltur",
        phase: "before",
        slug: "mountain-trip",
        startsAt: "2027-02-01T08:00:00.000Z",
      },
    ]);
    expect(
      await listMyBigEvents({
        db: asDb(),
        locale: "en",
        now: DURING,
        userId: "u-stranger",
      })
    ).toEqual([]);
  });
});
