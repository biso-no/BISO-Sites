import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  spyOn,
  test,
} from "bun:test";
import type { TablesDB } from "@repo/api";
import type { UserAuthContext } from "@/lib/authorization";
import { NATIONAL_CAMPUS_ID } from "@/lib/event-scope";
import { createFakeTablesDb, type FakeRow } from "@/test/fake-tables-db";

mock.module("server-only", () => ({}));

const fake = createFakeTablesDb();
const users = {
  create: mock(
    async (input: { email: string; name?: string; userId: string }) => ({
      $id: "u-new",
      email: input.email,
      name: input.name ?? "",
    })
  ),
  get: mock(async ({ userId }: { userId: string }) => ({
    $id: userId,
    email: `${userId}@mail.example`,
    name: `Account ${userId}`,
  })),
  list: mock(
    async (_input: {
      queries: string[];
    }): Promise<{ total: number; users: { $id: string }[] }> => ({
      total: 0,
      users: [],
    })
  ),
};
mock.module("@repo/api/server", () => ({
  createAdminClient: mock(async () => ({ db: fake.db, users })),
}));
mock.module("next/cache", () => ({
  revalidatePath: mock(() => undefined),
  revalidateTag: mock(() => undefined),
  unstable_cache:
    (fn: (...args: unknown[]) => unknown) =>
    (...args: unknown[]) =>
      fn(...args),
}));
// Same export names as the other mocks of this module: bun's module mocks
// are process-wide, so every file must provide the same shape.
const sendEmail = mock(async (_params: Record<string, unknown>) => ({}));
const isSmtpConfigured = mock(() => true);
mock.module("@repo/connectors/email", () => ({ isSmtpConfigured, sendEmail }));

function makeCtx(overrides: Partial<UserAuthContext> = {}): UserAuthContext {
  return {
    activeCampusId: undefined,
    campusNames: [],
    campusTeamIds: [],
    departmentNames: [],
    departmentTeamIds: [],
    email: "a@example.com",
    managedCampuses: [],
    managedCampusIds: [],
    name: "Admin",
    resolvedCampusIds: [],
    resolvedDepartmentIds: [],
    roles: [],
    userId: "admin-1",
    ...overrides,
  };
}

const globalAdmin = makeCtx({ roles: ["globaladmin"] });
const bergenAdmin = makeCtx({
  managedCampusIds: ["2"],
  resolvedCampusIds: ["2"],
  roles: ["campusadmin"],
  userId: "bergen-1",
});
const nobody = makeCtx({ userId: "student-1" });

let currentCtx: UserAuthContext = globalAdmin;
const logAuditEvent = mock(
  async (..._args: unknown[]): Promise<undefined> => undefined
);
mock.module("@/lib/authorization", () => ({
  requireAuth: mock(async () => currentCtx),
}));
mock.module("./audit-log", () => ({ logAuditEvent }));

const {
  getCheckinBoard,
  inviteCheckinHelper,
  listCheckinGrants,
  resendCheckinInvite,
  revokeCheckinGrant,
  tickFromAdmin,
} = await import("./big-event-checkin");
const { checkinAccessFor } = await import(
  "@repo/shared/big-events/checkin/access"
);

const EVENTS = "big_events";
const GROUPS = "big_event_groups";
const MEMBERS = "big_event_group_members";
const PARTICIPANTS = "big_event_participants";
const CHECKINS = "big_event_checkins";
const GRANTS = "big_event_checkin_grants";
const NOW = "2027-01-20T12:00:00.000Z";
const DAY_AFTER_END = "2027-01-28T17:00:00.000Z";

const eventRow = (id: string, campusId: string): FakeRow => ({
  $id: id,
  campus_id: campusId,
  department_id: null,
  ends_at: "2027-01-27T17:00:00.000Z",
  name_en: "Winter Games 2027",
  name_no: "Vinterlekene 2027",
  slug: `slug-${id}`,
  starts_at: "2027-01-24T07:00:00.000Z",
  status: "published",
});

function bus(
  id: string,
  eventId: string,
  campusId: string | null,
  fields: Record<string, unknown> = {}
): FakeRow {
  return {
    $id: id,
    big_event_id: eventId,
    campus_id: campusId,
    contact_name: null,
    contact_user_id: null,
    kind: "bus",
    name: id,
    ...fields,
  };
}

function person(id: string, eventId: string, campusId: string): FakeRow {
  return {
    $id: id,
    big_event_id: eventId,
    campus_id: campusId,
    first_name: id,
    last_name: "Nordmann",
    phone: `+47 ${id}`,
  };
}

function seat(participant: string, group: string, eventId: string): FakeRow {
  return {
    $id: `${participant}-${group}`,
    big_event_id: eventId,
    group_id: group,
    leg: "out",
    participant_id: participant,
  };
}

function grant(
  id: string,
  eventId: string,
  fields: Record<string, unknown> = {}
): FakeRow {
  return {
    $createdAt: "2027-01-10T10:00:00.000Z",
    $id: id,
    big_event_id: eventId,
    bus_ids: [],
    email: "helper@mail.example",
    expires_at: DAY_AFTER_END,
    granted_by: "admin-1",
    invited_at: null,
    name: "Helper",
    revoked_at: null,
    user_id: "u-helper",
    ...fields,
  };
}

/**
 * "b1": a Bergen big event with Bergen bus "Buss 1" (Per seated, a contact
 * with an account) and a stray Oslo bus. "wg": a National big event with a
 * Bergen and an Oslo bus, both with contacts.
 */
function seed(extra: Record<string, FakeRow[]> = {}): void {
  fake.reset({
    [CHECKINS]: [],
    [EVENTS]: [eventRow("b1", "2"), eventRow("wg", NATIONAL_CAMPUS_ID)],
    [GRANTS]: [],
    [GROUPS]: [
      bus("Buss 1", "b1", "2", {
        contact_name: "Kari Kontakt",
        contact_user_id: "u-kari",
      }),
      bus("Oslo B", "b1", "1"),
      bus("Bergen 1", "wg", "2", {
        contact_user_id: "u-bc",
        home_departs_at: "2027-01-27T10:00:00.000Z",
        out_departs_at: "2027-01-24T06:30:00.000Z",
      }),
      bus("Oslo 1", "wg", "1", {
        contact_name: "Ola Oslo",
        contact_user_id: "u-oc",
      }),
      { $id: "room-1", big_event_id: "wg", campus_id: "2", kind: "room" },
    ],
    [MEMBERS]: [
      seat("per", "Buss 1", "b1"),
      seat("ola", "Bergen 1", "wg"),
      seat("kari", "Oslo 1", "wg"),
    ],
    [PARTICIPANTS]: [
      person("per", "b1", "2"),
      person("nils", "b1", "2"),
      person("ola", "wg", "2"),
      person("kari", "wg", "1"),
    ],
    ...extra,
  });
}

const auditCalls = () =>
  logAuditEvent.mock.calls.map((call) => call as unknown[]);

beforeEach(() => {
  currentCtx = globalAdmin;
  seed();
  setSystemTime(new Date(NOW));
  for (const fn of [
    logAuditEvent,
    sendEmail,
    isSmtpConfigured,
    users.create,
    users.get,
    users.list,
  ]) {
    fn.mockClear();
  }
  isSmtpConfigured.mockImplementation(() => true);
  sendEmail.mockImplementation(async () => ({}));
  users.list.mockImplementation(async () => ({ total: 0, users: [] }));
});

afterEach(() => {
  setSystemTime();
});

describe("who can check in", () => {
  test("campus admins only see their campus's buses", async () => {
    currentCtx = bergenAdmin;
    seed({
      [GRANTS]: [
        grant("g-mixed", "wg", { bus_ids: ["Bergen 1", "Oslo 1"] }),
        grant("g-oslo", "wg", { bus_ids: ["Oslo 1"], name: "Oslo helper" }),
      ],
    });
    const listed = await listCheckinGrants("wg");
    if (!listed.ok) {
      throw new Error(listed.error);
    }
    expect(listed.contacts).toEqual([
      {
        busId: "Bergen 1",
        busName: "Bergen 1",
        name: "Account u-bc",
        userId: "u-bc",
      },
    ]);
    const mixed = listed.grants.find((view) => view.id === "g-mixed");
    expect(mixed).toMatchObject({
      buses: [{ id: "Bergen 1", name: "Bergen 1" }],
      otherCampusBuses: 1,
    });
    // A grant naming only other campuses' buses isn't listed (R11).
    expect(listed.grants.map((view) => view.id)).toEqual(["g-mixed"]);
    // Naming another campus's bus: read-only for a campus admin (R10).
    expect(mixed?.canManage).toBe(false);
    expect(listed.canManage).toBe(true);
    expect(listed.canGrantAllBuses).toBe(false);
    expect(listed.buses).toEqual([
      { contactName: null, id: "Bergen 1", name: "Bergen 1" },
    ]);

    const board = await getCheckinBoard("wg");
    if (!board.ok) {
      throw new Error(board.error);
    }
    expect(board.buses.map((row) => row.id)).toEqual(["Bergen 1"]);
    expect(board.buses[0]?.legs.out).toEqual({
      missing: [
        {
          name: "ola Nordmann",
          participantId: "ola",
          phone: "+47 ola",
          rodeOut: false,
        },
      ],
      onBoard: 0,
      onBoardPeople: [],
      total: 1,
    });
    expect(board.buses[0]?.canTick).toBe(true);
    // The board opens on the leg of the day (Task 5).
    expect(board.buses[0]?.departsAt).toEqual({
      home: "2027-01-27T10:00:00.000Z",
      out: "2027-01-24T06:30:00.000Z",
    });

    currentCtx = globalAdmin;
    const all = await getCheckinBoard("wg");
    expect(all.ok && all.buses.map((row) => row.id)).toEqual([
      "Bergen 1",
      "Oslo 1",
    ]);
  });

  test("lists the bus contacts and offers the default end", async () => {
    const listed = await listCheckinGrants("b1");
    if (!listed.ok) {
      throw new Error(listed.error);
    }
    expect(listed.contacts).toEqual([
      {
        busId: "Buss 1",
        busName: "Buss 1",
        name: "Kari Kontakt",
        userId: "u-kari",
      },
    ]);
    expect(listed.defaultExpiresAt).toBe(DAY_AFTER_END);
    expect(listed.canManage).toBe(true);
    expect(listed.canGrantAllBuses).toBe(true);
    expect(listed.buses.map((row) => row.id)).toEqual(["Buss 1", "Oslo B"]);
  });

  test("inviting reuses an existing account and sends the email", async () => {
    users.list.mockImplementation(async () => ({
      total: 1,
      users: [{ $id: "u-existing" }],
    }));
    const result = await inviteCheckinHelper("b1", {
      busIds: [],
      email: " Helper@Mail.Example ",
      name: "Helper",
    });
    expect(result).toMatchObject({
      emailed: true,
      grant: { allBuses: true, expiresAt: DAY_AFTER_END, status: "active" },
      merged: false,
      ok: true,
    });
    expect(users.create).not.toHaveBeenCalled();
    expect(fake.rows(GRANTS)).toEqual([
      expect.objectContaining({
        big_event_id: "b1",
        bus_ids: [],
        email: "helper@mail.example",
        expires_at: DAY_AFTER_END,
        granted_by: "admin-1",
        invited_at: NOW,
        name: "Helper",
        revoked_at: null,
        user_id: "u-existing",
      }),
    ]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const sent = sendEmail.mock.calls[0]?.[0] as Record<string, string>;
    expect(sent.to).toBe("helper@mail.example");
    expect(sent.subject).toContain("Innsjekk på buss: Vinterlekene 2027");
    expect(sent.text).toContain("Skanner → Innsjekk på buss.");

    // Ids and counts only in the audit log.
    const [, action, options] = auditCalls()[0] ?? [];
    expect(action).toBe("big_event.checkin_grant.invite");
    const logged = JSON.stringify(options);
    expect(logged).not.toContain("mail.example");
    expect(logged).not.toContain("Helper");

    // Inviting again adds to the active grant: all buses stay all buses,
    // and the later end is kept (ruling R13).
    const again = await inviteCheckinHelper("b1", {
      busIds: ["Buss 1"],
      email: "helper@mail.example",
      expiresAt: "2027-01-26T00:00:00.000Z",
    });
    expect(again).toMatchObject({
      emailed: true,
      grant: { allBuses: true, expiresAt: DAY_AFTER_END },
      merged: true,
      ok: true,
    });
    expect(fake.rows(GRANTS)).toHaveLength(1);
    expect(fake.rows(GRANTS)[0]).toMatchObject({
      bus_ids: [],
      expires_at: DAY_AFTER_END,
      name: "Helper",
    });
  });

  test("re-inviting adds buses and never shortens access", async () => {
    seed({
      [GRANTS]: [
        grant("g1", "wg", {
          bus_ids: ["Bergen 1"],
          expires_at: "2027-01-25T12:00:00.000Z",
        }),
      ],
    });
    users.list.mockImplementation(async () => ({
      total: 1,
      users: [{ $id: "u-helper" }],
    }));

    // Union of the buses; the later end wins.
    const added = await inviteCheckinHelper("wg", {
      busIds: ["Oslo 1"],
      email: "helper@mail.example",
      expiresAt: "2027-01-26T12:00:00.000Z",
    });
    expect(added).toMatchObject({
      grant: {
        allBuses: false,
        buses: [
          { id: "Bergen 1", name: "Bergen 1" },
          { id: "Oslo 1", name: "Oslo 1" },
        ],
        expiresAt: "2027-01-26T12:00:00.000Z",
        id: "g1",
      },
      merged: true,
      ok: true,
    });
    expect(fake.rows(GRANTS)).toEqual([
      expect.objectContaining({
        $id: "g1",
        bus_ids: ["Bergen 1", "Oslo 1"],
        expires_at: "2027-01-26T12:00:00.000Z",
      }),
    ]);

    // An earlier end and a bus they already have change nothing.
    await inviteCheckinHelper("wg", {
      busIds: ["Oslo 1"],
      email: "helper@mail.example",
      expiresAt: "2027-01-21T12:00:00.000Z",
    });
    expect(fake.rows(GRANTS)[0]).toMatchObject({
      bus_ids: ["Bergen 1", "Oslo 1"],
      expires_at: "2027-01-26T12:00:00.000Z",
    });

    // All buses makes it all buses; no end chosen means the default end.
    const all = await inviteCheckinHelper("wg", {
      busIds: [],
      email: "helper@mail.example",
    });
    expect(all).toMatchObject({
      grant: { allBuses: true, expiresAt: DAY_AFTER_END },
      merged: true,
    });
    expect(fake.rows(GRANTS)).toHaveLength(1);
    expect(fake.rows(GRANTS)[0]).toMatchObject({
      bus_ids: [],
      expires_at: DAY_AFTER_END,
    });
  });

  test("a campus admin's re-invite merges only into a grant they manage", async () => {
    seed({
      [GRANTS]: [
        grant("g-mixed", "wg", { bus_ids: ["Bergen 1", "Oslo 1"] }),
        grant("g-bergen", "wg", {
          bus_ids: ["Bergen 1"],
          expires_at: "2027-01-25T12:00:00.000Z",
        }),
      ],
    });
    users.list.mockImplementation(async () => ({
      total: 1,
      users: [{ $id: "u-helper" }],
    }));
    currentCtx = bergenAdmin;
    expect(
      await inviteCheckinHelper("wg", {
        busIds: ["Bergen 1"],
        email: "helper@mail.example",
      })
    ).toMatchObject({ grant: { id: "g-bergen" }, merged: true, ok: true });
    expect(fake.rows(GRANTS)).toEqual([
      expect.objectContaining({
        $id: "g-mixed",
        bus_ids: ["Bergen 1", "Oslo 1"],
        expires_at: DAY_AFTER_END,
      }),
      expect.objectContaining({
        $id: "g-bergen",
        bus_ids: ["Bergen 1"],
        expires_at: DAY_AFTER_END,
      }),
    ]);
  });

  test("a new address gets an account; a failed email keeps the grant", async () => {
    sendEmail.mockImplementation(() => Promise.reject(new Error("relay down")));
    const logged = spyOn(console, "error").mockImplementation(() => undefined);
    const result = await inviteCheckinHelper("b1", {
      busIds: ["Buss 1"],
      email: "new@mail.example",
      name: null,
    });
    logged.mockRestore();
    expect(result).toMatchObject({ emailed: false, ok: true });
    expect(users.create).toHaveBeenCalledTimes(1);
    expect(fake.rows(GRANTS)).toEqual([
      expect.objectContaining({ invited_at: null, user_id: "u-new" }),
    ]);
  });

  test("a grant can't name a bus the caller can't manage", async () => {
    currentCtx = bergenAdmin;
    for (const busIds of [["Oslo B"], ["Buss 1", "Oslo B"], []]) {
      expect(
        await inviteCheckinHelper("b1", {
          busIds,
          email: "helper@mail.example",
        })
      ).toEqual({ error: "no_access", ok: false });
    }
    expect(
      await inviteCheckinHelper("b1", {
        busIds: ["Bergen 1"],
        email: "helper@mail.example",
      })
    ).toEqual({ error: "not_found", ok: false });
    expect(
      await inviteCheckinHelper("b1", {
        busIds: ["Buss 1"],
        email: "helper@mail.example",
        expiresAt: "2027-01-19T00:00:00.000Z",
      })
    ).toEqual({ error: "invalid", ok: false });
    expect(fake.rows(GRANTS)).toEqual([]);
    expect(users.list).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();

    expect(
      await inviteCheckinHelper("b1", {
        busIds: ["Buss 1"],
        email: "helper@mail.example",
      })
    ).toMatchObject({ ok: true });
  });

  test("a campus admin on a National event can grant and revoke a helper for their own bus", async () => {
    currentCtx = bergenAdmin;
    const invited = await inviteCheckinHelper("wg", {
      busIds: ["Bergen 1"],
      email: "helper@mail.example",
      name: "Helper",
    });
    expect(invited).toMatchObject({
      emailed: true,
      grant: { buses: [{ id: "Bergen 1", name: "Bergen 1" }], canManage: true },
      ok: true,
    });
    const [row] = fake.rows(GRANTS);
    expect(row).toMatchObject({ big_event_id: "wg", bus_ids: ["Bergen 1"] });
    expect(await resendCheckinInvite(row?.$id ?? "")).toMatchObject({
      emailed: true,
      ok: true,
    });
    expect(await revokeCheckinGrant(row?.$id ?? "")).toMatchObject({
      grant: { status: "revoked" },
      ok: true,
    });
  });

  test("a campus admin on a National event can't grant all buses or another campus's bus", async () => {
    seed({
      [GRANTS]: [
        grant("g-all", "wg"),
        grant("g-oslo", "wg", { bus_ids: ["Oslo 1"] }),
        grant("g-mixed", "wg", { bus_ids: ["Bergen 1", "Oslo 1"] }),
      ],
    });
    currentCtx = bergenAdmin;
    for (const busIds of [[], ["Oslo 1"], ["Bergen 1", "Oslo 1"]]) {
      expect(
        await inviteCheckinHelper("wg", {
          busIds,
          email: "new@mail.example",
        })
      ).toEqual({ error: "no_access", ok: false });
    }
    for (const id of ["g-all", "g-oslo", "g-mixed"]) {
      expect(await revokeCheckinGrant(id)).toEqual({
        error: "no_access",
        ok: false,
      });
      expect(await resendCheckinInvite(id)).toEqual({
        error: "no_access",
        ok: false,
      });
    }
    expect(fake.rows(GRANTS).every((row) => row.revoked_at === null)).toBe(
      true
    );
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("a Bergen admin doesn't see an Oslo-only helper's name or email", async () => {
    seed({
      [GRANTS]: [
        grant("g-oslo", "wg", {
          bus_ids: ["Oslo 1"],
          email: "oslo.helper@mail.example",
          name: "Oslo Helper",
        }),
        grant("g-all", "wg", { email: "all@mail.example", name: "All Buses" }),
      ],
    });
    currentCtx = bergenAdmin;
    const listed = await listCheckinGrants("wg");
    expect(JSON.stringify(listed)).not.toContain("oslo.helper@mail.example");
    expect(JSON.stringify(listed)).not.toContain("Oslo Helper");
    expect(listed.ok && listed.grants).toEqual([
      expect.objectContaining({
        allBuses: true,
        canManage: false,
        id: "g-all",
      }),
    ]);

    currentCtx = globalAdmin;
    const all = await listCheckinGrants("wg");
    expect(all.ok && all.grants.map((view) => view.id).sort()).toEqual([
      "g-all",
      "g-oslo",
    ]);
  });

  test("a campus admin's invite doesn't change a grant they can't manage", async () => {
    seed({
      [GRANTS]: [
        grant("g-all", "b1", { user_id: "u-new" }),
        grant("g-mixed", "wg", {
          bus_ids: ["Bergen 1", "Oslo 1"],
          expires_at: "2027-01-25T12:00:00.000Z",
          user_id: "u-new",
        }),
      ],
    });
    currentCtx = bergenAdmin;
    expect(
      await inviteCheckinHelper("b1", {
        busIds: ["Buss 1"],
        email: "helper@mail.example",
      })
    ).toMatchObject({ merged: false, ok: true });
    expect(
      await inviteCheckinHelper("wg", {
        busIds: ["Bergen 1"],
        email: "helper@mail.example",
      })
    ).toMatchObject({ merged: false, ok: true });
    // A new grant for the caller's buses each time; the others are as they were.
    expect(fake.rows(GRANTS)).toHaveLength(4);
    expect(fake.rows(GRANTS)[0]).toMatchObject({ $id: "g-all", bus_ids: [] });
    expect(fake.rows(GRANTS)[1]).toMatchObject({
      $id: "g-mixed",
      bus_ids: ["Bergen 1", "Oslo 1"],
      expires_at: "2027-01-25T12:00:00.000Z",
    });
    expect(fake.rows(GRANTS).slice(2)).toEqual([
      expect.objectContaining({ big_event_id: "b1", bus_ids: ["Buss 1"] }),
      expect.objectContaining({ big_event_id: "wg", bus_ids: ["Bergen 1"] }),
    ]);
    expect(await revokeCheckinGrant("g-all")).toEqual({
      error: "no_access",
      ok: false,
    });
    expect(await resendCheckinInvite("g-all")).toEqual({
      error: "no_access",
      ok: false,
    });
  });

  test("access that has already ended is refused, and nothing is emailed", async () => {
    seed({
      [GRANTS]: [
        grant("g-old", "b1", {
          bus_ids: ["Buss 1"],
          expires_at: "2027-01-19T12:00:00.000Z",
        }),
      ],
    });
    // The grant's own end has passed.
    expect(await resendCheckinInvite("g-old")).toEqual({
      error: "ended",
      ok: false,
    });

    // After the big event's end + 1 day, even the untouched default has passed.
    setSystemTime(new Date("2027-01-29T12:00:00.000Z"));
    for (const expiresAt of [null, "2027-02-10T12:00:00.000Z"]) {
      expect(
        await inviteCheckinHelper("b1", {
          busIds: ["Buss 1"],
          email: "helper@mail.example",
          expiresAt,
        })
      ).toEqual({ error: "ended", ok: false });
    }
    expect(fake.rows(GRANTS)).toHaveLength(1);
    expect(users.list).not.toHaveBeenCalled();
    expect(users.create).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  test("an address Appwrite refuses is invalid; a 409 race finds the account", async () => {
    users.create.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error("Invalid email"), { code: 400 }))
    );
    expect(
      await inviteCheckinHelper("b1", {
        busIds: ["Buss 1"],
        email: "odd@mail.example",
      })
    ).toEqual({ error: "invalid", ok: false });
    expect(fake.rows(GRANTS)).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();

    // Someone else created the account between the lookup and the create.
    users.list
      .mockImplementationOnce(async () => ({ total: 0, users: [] }))
      .mockImplementationOnce(async () => ({
        total: 1,
        users: [{ $id: "u-race" }],
      }));
    users.create.mockImplementationOnce(() =>
      Promise.reject(
        Object.assign(new Error("User already exists"), { code: 409 })
      )
    );
    expect(
      await inviteCheckinHelper("b1", {
        busIds: ["Buss 1"],
        email: "race@mail.example",
      })
    ).toMatchObject({ merged: false, ok: true });
    expect(fake.rows(GRANTS)).toEqual([
      expect.objectContaining({ user_id: "u-race" }),
    ]);

    // Anything else still fails loudly.
    users.create.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error("down"), { code: 503 }))
    );
    await expect(
      inviteCheckinHelper("b1", {
        busIds: ["Buss 1"],
        email: "later@mail.example",
      })
    ).rejects.toThrow("down");
  });

  test("revoke stops access", async () => {
    seed({ [GRANTS]: [grant("g1", "b1")] });
    const db = fake.db as unknown as TablesDB;
    const now = new Date(NOW);
    expect(await checkinAccessFor({ db, now, userId: "u-helper" })).toEqual([
      expect.objectContaining({ bigEventId: "b1", busIds: "all" }),
    ]);

    const revoked = await revokeCheckinGrant("g1");
    expect(revoked).toMatchObject({
      grant: { revokedAt: NOW, status: "revoked" },
      ok: true,
    });
    expect(await checkinAccessFor({ db, now, userId: "u-helper" })).toEqual([]);
    expect(auditCalls().map((call) => call[1])).toEqual([
      "big_event.checkin_grant.revoke",
    ]);

    // Again: keeps the first time, logs nothing; no invite for a revoked grant.
    setSystemTime(new Date("2027-01-21T12:00:00.000Z"));
    expect(await revokeCheckinGrant("g1")).toMatchObject({
      grant: { revokedAt: NOW },
      ok: true,
    });
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    expect(await resendCheckinInvite("g1")).toEqual({
      error: "invalid",
      ok: false,
    });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("resend emails an active grant again", async () => {
    seed({ [GRANTS]: [grant("g1", "b1", { bus_ids: ["Buss 1"] })] });
    const result = await resendCheckinInvite("g1");
    expect(result).toMatchObject({
      emailed: true,
      grant: { invitedAt: NOW },
      ok: true,
    });
    const sent = sendEmail.mock.calls[0]?.[0] as Record<string, string>;
    expect(sent.text).toContain("Bussene dine: Buss 1.");
    isSmtpConfigured.mockImplementation(() => false);
    expect(await resendCheckinInvite("g1")).toMatchObject({
      emailed: false,
      ok: true,
    });
    expect(await resendCheckinInvite("missing")).toEqual({
      error: "not_found",
      ok: false,
    });
  });
});

describe("live board and ticks", () => {
  test("admin tick is logged with the admin as helper", async () => {
    const result = await tickFromAdmin("b1", {
      busId: "Buss 1",
      leg: "out",
      participantId: "per",
      undo: false,
    });
    expect(result).toMatchObject({
      ok: true,
      onBoard: 1,
      person: { checkedIn: true, method: "manual", participantId: "per" },
      total: 1,
    });
    expect(fake.rows(CHECKINS)).toEqual([
      expect.objectContaining({
        action: "check_in",
        at: NOW,
        big_event_id: "b1",
        by_user_id: "admin-1",
        group_id: "Buss 1",
        leg: "out",
        method: "manual",
        participant_id: "per",
      }),
    ]);
    expect(auditCalls()[0]?.slice(1)).toEqual([
      "big_event.checkin.tick",
      {
        payload: { bus_id: "Buss 1", leg: "out", participant_id: "per" },
        resourceId: "b1",
        resourceType: "big_event",
      },
    ]);

    // A later moment: rows at the same instant are ordered by id, and
    // `ID.unique()` ids within one millisecond are random.
    setSystemTime(new Date("2027-01-20T12:00:05.000Z"));
    const undone = await tickFromAdmin("b1", {
      busId: "Buss 1",
      leg: "out",
      participantId: "per",
      undo: true,
    });
    expect(undone).toMatchObject({ ok: true, onBoard: 0 });
    expect(fake.rows(CHECKINS).at(-1)).toMatchObject({
      action: "undo",
      by_user_id: "admin-1",
    });
    expect(auditCalls()[1]?.[1]).toBe("big_event.checkin.undo");
  });

  test("ticks are refused off the caller's buses, off the bus or off the big event", async () => {
    const tickOn = (bigEventId: string, busId: string, participantId: string) =>
      tickFromAdmin(bigEventId, { busId, leg: "out", participantId });
    currentCtx = bergenAdmin;
    expect(await tickOn("wg", "Oslo 1", "kari")).toEqual({
      error: "no_access",
      ok: false,
    });
    expect(await tickOn("wg", "Buss 1", "ola")).toEqual({
      error: "not_found",
      ok: false,
    });
    expect(await tickOn("wg", "room-1", "ola")).toEqual({
      error: "not_found",
      ok: false,
    });
    expect(await tickOn("b1", "Buss 1", "nils")).toEqual({
      error: "not_on_bus",
      ok: false,
    });
    expect(
      await tickFromAdmin("b1", {
        busId: "Buss 1",
        leg: "sideways" as "out",
        participantId: "per",
      })
    ).toEqual({ error: "invalid", ok: false });
    expect(fake.rows(CHECKINS)).toEqual([]);
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  test("no access to the big event refuses every action", async () => {
    seed({ [GRANTS]: [grant("g1", "b1")] });
    currentCtx = nobody;
    const refused = { error: "no_access", ok: false } as const;
    expect(await listCheckinGrants("b1")).toEqual(refused);
    expect(await getCheckinBoard("b1")).toEqual(refused);
    expect(
      await inviteCheckinHelper("b1", {
        busIds: [],
        email: "helper@mail.example",
      })
    ).toEqual(refused);
    expect(await resendCheckinInvite("g1")).toEqual(refused);
    expect(await revokeCheckinGrant("g1")).toEqual(refused);
    expect(
      await tickFromAdmin("b1", {
        busId: "Buss 1",
        leg: "out",
        participantId: "per",
      })
    ).toEqual(refused);
    expect(await listCheckinGrants("missing")).toEqual(refused);
  });
});
