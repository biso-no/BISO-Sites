import { beforeEach, describe, expect, mock, test } from "bun:test";
import {
  EventsCoverPattern,
  EventsLocationMode,
  EventsPricingMode,
  EventsPublishMode,
  EventsStatus,
} from "@repo/api/types/appwrite";
import type { EventUpsertInput } from "@repo/shared/types/events";
import type { UserAuthContext } from "@/lib/authorization";

const db = {
  createRow: mock(),
  deleteRow: mock(),
  getRow: mock(),
  listRows: mock(),
  updateRow: mock(),
  upsertRow: mock(),
};

function makeCtx(overrides: Partial<UserAuthContext> = {}): UserAuthContext {
  return {
    activeCampusId: undefined,
    campusNames: [],
    campusTeamIds: [],
    departmentNames: [],
    departmentTeamIds: [],
    email: null,
    managedCampuses: [],
    managedCampusIds: [],
    name: null,
    resolvedCampusIds: [],
    resolvedDepartmentIds: [],
    roles: [],
    userId: "user-1",
    ...overrides,
  };
}

const departmentCtx = makeCtx({
  campusNames: ["Oslo"],
  departmentNames: ["Sosialutvalget"],
  departmentTeamIds: ["sg-app-dept-sosialutvalget"],
  resolvedCampusIds: ["campus-oslo"],
  resolvedDepartmentIds: ["dept-1"],
});

let currentCtx: UserAuthContext = departmentCtx;

const departmentEventValues: EventUpsertInput = {
  campus_id: "campus-oslo",
  capacity: 100,
  category: null,
  contact_email: null,
  contact_name: null,
  contact_role: null,
  cover_pattern: EventsCoverPattern.DOTTED,
  department_id: "dept-1",
  description_en: "<p>English source</p>",
  description_no: "<p>Norsk kilde</p>",
  end_date: null,
  image: null,
  is_collection: false,
  location: null,
  location_mode: EventsLocationMode.PHYSICAL,
  member_only: false,
  member_price: null,
  notify_push: false,
  online_url: null,
  price: null,
  pricing_mode: EventsPricingMode.FREE,
  publish_mode: EventsPublishMode.NOW,
  registration_deadline: null,
  scheduled_publish_at: null,
  short_description_en: "English source teaser",
  short_description_no: "Norsk kildeingress",
  slug: "student-event",
  start_date: null,
  status: EventsStatus.DRAFT,
  tags: [],
  ticket_url: null,
  title_en: "English source title",
  title_no: "Norsk kildetittel",
  waitlist: false,
};

mock.module("@repo/api/server", () => ({
  createAdminClient: mock(async () => ({ db })),
  createSessionClient: mock(async () => ({ db })),
}));
mock.module("@/lib/authorization", () => ({
  requireAuth: mock(async () => currentCtx),
}));
mock.module("@/lib/recruitment", () => ({
  loadRecruitmentLookups: mock(async () => ({
    campusIdsByName: new Map([["Oslo", "campus-oslo"]]),
    campusNamesById: new Map([["campus-oslo", "Oslo"]]),
    departmentIdsByName: new Map([["Sosialutvalget", "dept-1"]]),
    departmentNamesById: new Map([["dept-1", "Sosialutvalget"]]),
  })),
}));
mock.module("next/cache", () => ({
  revalidatePath: mock(() => undefined),
}));
mock.module("./audit-log", () => ({
  logAuditEvent: mock(async () => undefined),
}));
// NOTE: never mock.module("./announcements") here — bun module mocks are
// process-wide and would clobber the real announcements action module for
// every later test file in the suite.
const dispatchAnnouncement = mock(async () => ({ recipients: 0 }));
mock.module("@/lib/announcements/send", () => ({
  buildPushData: mock(() => ({})),
  buildDeepLink: mock(() => "biso://announcements/announcement-1"),
  dispatchAnnouncement,
}));

const { createEvent, getEvent, publishEvent, updateEvent } = await import(
  "./events"
);
const { listEventRsvps } = await import("./event-rsvps");

function mockEventRow(event: Record<string, unknown> | null): void {
  db.listRows.mockImplementation((_databaseId: string, tableId: string) => {
    if (tableId === "events") {
      return { rows: event ? [event] : [], total: event ? 1 : 0 };
    }
    return { rows: [], total: 0 };
  });
}

beforeEach(() => {
  currentCtx = departmentCtx;
  dispatchAnnouncement.mockClear();
  db.createRow.mockReset();
  db.deleteRow.mockReset();
  db.getRow.mockReset();
  db.listRows.mockReset();
  db.updateRow.mockReset();
  db.upsertRow.mockReset();

  db.getRow.mockImplementation(
    (_databaseId: string, tableId: string, rowId: string) => {
      if (tableId === "departments") {
        return { $id: rowId, campus: { $id: "campus-oslo" } };
      }
      throw new Error(`Unexpected getRow for ${tableId}`);
    }
  );
  db.upsertRow.mockImplementation(
    async (
      _databaseId: string,
      _tableId: string,
      rowId: string,
      data: Record<string, unknown>
    ) => ({ $id: rowId, ...data })
  );
  db.createRow.mockImplementation(
    async (
      _databaseId: string,
      _tableId: string,
      rowId: string,
      data: Record<string, unknown>
    ) => ({ $id: rowId, ...data })
  );
  db.listRows.mockResolvedValue({ rows: [], total: 0 });
  db.deleteRow.mockImplementation(async () => undefined);
});

describe("event relationship persistence", () => {
  test("createEvent persists ownership and both nested locales", async () => {
    const result = await createEvent(departmentEventValues);

    expect(result).toEqual({ data: expect.any(String) });
    expect(db.upsertRow).toHaveBeenCalledWith(
      "app",
      "events",
      expect.any(String),
      expect.objectContaining({
        campus: "campus-oslo",
        department: "dept-1",
        translation_refs: expect.arrayContaining([
          expect.objectContaining({
            $permissions: expect.any(Array),
            content_type: "event",
            locale: "no",
          }),
          expect.objectContaining({ content_type: "event", locale: "en" }),
        ]),
      }),
      expect.any(Array)
    );
  });

  test("department author cannot create outside their department", async () => {
    const result = await createEvent({
      ...departmentEventValues,
      department_id: "dept-other",
    });

    expect(result).toEqual({
      error: "Unauthorized: no write access to this department",
    });
    expect(db.upsertRow).not.toHaveBeenCalled();
  });

  test("updateEvent authorizes the persisted relationship scope", async () => {
    mockEventRow({
      $id: "event-1",
      campus: { $id: "campus-bergen" },
      department: { $id: "dept-9" },
      member_only: false,
      status: "draft",
    });

    const result = await updateEvent("event-1", departmentEventValues);

    expect(result).toEqual({ error: "Unauthorized: no access to this campus" });
    expect(db.upsertRow).not.toHaveBeenCalled();
  });

  test("getEvent hides rows outside the relationship scope", async () => {
    mockEventRow({
      $id: "event-1",
      campus: { $id: "campus-bergen" },
      department: { $id: "dept-9" },
      status: "published",
    });

    await expect(getEvent("event-1")).resolves.toBeNull();
  });
});

describe("event push on publish", () => {
  const storedEvent = {
    $id: "event-1",
    campus: { $id: "campus-oslo" },
    department: { $id: "dept-1" },
    member_only: false,
    notify_push: true,
    slug: "student-event",
  };
  const publishedValues: EventUpsertInput = {
    ...departmentEventValues,
    notify_push: true,
    status: EventsStatus.PUBLISHED,
  };

  const expectNoDirectPush = () => {
    expect(dispatchAnnouncement).not.toHaveBeenCalled();
    const announcementCalls = db.createRow.mock.calls.filter(
      (call: unknown[]) => call[1] === "announcements"
    );
    expect(announcementCalls).toHaveLength(0);
  };

  test("publishing an event with notify on no longer pushes directly", async () => {
    mockEventRow({ ...storedEvent, status: "draft" });
    await updateEvent("event-1", publishedValues);
    expectNoDirectPush();

    mockEventRow({ ...storedEvent, status: "draft" });
    await publishEvent("event-1");
    expectNoDirectPush();

    await createEvent(publishedValues);
    expectNoDirectPush();
  });
});

describe("national events for campus admins", () => {
  const osloCampusAdmin = makeCtx({
    campusNames: ["Oslo"],
    managedCampuses: ["Oslo"],
    managedCampusIds: ["1"],
    resolvedCampusIds: ["1"],
    roles: ["campusadmin"],
  });

  test("a campus admin can create a national event", async () => {
    currentCtx = osloCampusAdmin;
    const result = await createEvent({
      ...departmentEventValues,
      campus_id: "5",
      department_id: null,
    });

    expect(result).toEqual({ data: expect.any(String) });
    expect(db.upsertRow).toHaveBeenCalledWith(
      "app",
      "events",
      expect.any(String),
      expect.objectContaining({ campus: "5" }),
      expect.any(Array)
    );
  });

  test("a campus admin still cannot create events for another campus", async () => {
    currentCtx = osloCampusAdmin;
    const result = await createEvent({
      ...departmentEventValues,
      campus_id: "2",
      department_id: null,
    });

    expect(result).toEqual({
      error: "Unauthorized: no write access to this campus",
    });
    expect(db.upsertRow).not.toHaveBeenCalled();
  });

  test("a department author cannot create a national event", async () => {
    const result = await createEvent({
      ...departmentEventValues,
      campus_id: "5",
      department_id: null,
    });

    expect(result).toEqual({ error: expect.stringContaining("Unauthorized") });
    expect(db.upsertRow).not.toHaveBeenCalled();
  });
});

describe("event RSVP scope", () => {
  test("RSVPs are listed for an event in the caller's scope", async () => {
    db.listRows.mockImplementation((_databaseId: string, tableId: string) => {
      if (tableId === "events") {
        return {
          rows: [
            {
              $id: "event-1",
              campus: { $id: "campus-oslo" },
              campus_id: "campus-oslo",
              department: { $id: "dept-1" },
              status: "published",
            },
          ],
          total: 1,
        };
      }
      if (tableId === "event_rsvps") {
        return {
          rows: [
            {
              $id: "rsvp-1",
              $updatedAt: "2026-10-20T10:00:00.000Z",
              status: "going",
              user_id: "student-1",
            },
          ],
          total: 1,
        };
      }
      return {
        rows: [{ $id: "student-1", email: "kari@bi.no", name: "Kari" }],
        total: 1,
      };
    });

    expect(await listEventRsvps("event-1")).toEqual([
      {
        email: "kari@bi.no",
        name: "Kari",
        status: "going",
        updatedAt: "2026-10-20T10:00:00.000Z",
        userId: "student-1",
      },
    ]);
  });

  test("RSVPs are not read outside the parent event's scope", async () => {
    mockEventRow({
      $id: "event-1",
      campus: { $id: "campus-bergen" },
      department: { $id: "dept-9" },
      status: "published",
    });

    expect(await listEventRsvps("event-1")).toEqual([]);
    const tables = db.listRows.mock.calls.map((call) => call[1]);
    expect(tables).not.toContain("event_rsvps");
  });
});

describe("event notify_push national guard", () => {
  test("moving a notify-on campus event to National does not carry the flag", async () => {
    currentCtx = makeCtx({
      campusNames: ["Oslo"],
      managedCampusIds: ["campus-oslo"],
      resolvedCampusIds: ["campus-oslo"],
      roles: ["campusadmin"],
    });
    mockEventRow({
      $id: "event-1",
      campus_id: "campus-oslo",
      department_id: null,
      member_only: false,
      notify_push: true,
      status: "draft",
    });

    await updateEvent("event-1", {
      ...departmentEventValues,
      campus_id: "5",
      department_id: null,
      notify_push: true,
    });

    const call = db.upsertRow.mock.calls.find((c) => c[1] === "events");
    expect(call?.[3]).toEqual(expect.objectContaining({ notify_push: false }));
  });
});

describe("event read permissions follow status", () => {
  const PUBLIC_READ = ['read("any")'];

  async function createWith(
    status: EventsStatus,
    memberOnly: boolean
  ): Promise<{ row: unknown; translations: { $permissions: unknown }[] }> {
    db.upsertRow.mockClear();
    await createEvent({
      ...departmentEventValues,
      member_only: memberOnly,
      status,
    });
    const call = db.upsertRow.mock.calls[0] as unknown[];
    const data = call[3] as { translation_refs: { $permissions: unknown }[] };
    return { row: call[4], translations: data.translation_refs };
  }

  test("a published members-only event is readable by anyone", async () => {
    const { row, translations } = await createWith(
      EventsStatus.PUBLISHED,
      true
    );
    expect(row).toEqual(PUBLIC_READ);
    expect(translations).toHaveLength(2);
    for (const translation of translations) {
      expect(translation.$permissions).toEqual(PUBLIC_READ);
    }
  });

  test("a cancelled event stays readable by anyone", async () => {
    const { row, translations } = await createWith(
      EventsStatus.CANCELLED,
      false
    );
    expect(row).toEqual(PUBLIC_READ);
    for (const translation of translations) {
      expect(translation.$permissions).toEqual(PUBLIC_READ);
    }
  });

  test("a draft event has no read permission", async () => {
    const { row, translations } = await createWith(EventsStatus.DRAFT, true);
    expect(row).toEqual([]);
    for (const translation of translations) {
      expect(translation.$permissions).toEqual([]);
    }
  });
});
