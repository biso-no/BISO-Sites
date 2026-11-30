import { beforeEach, describe, expect, mock, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { UserAuthContext } from "@/lib/authorization";

// `mock.module` is process-wide, so the action modules stay real: only what
// they reach (the session, the database, the framework) is stubbed.
mock.module("server-only", () => ({}));

const ctx: UserAuthContext = {
  activeCampusId: undefined,
  campusNames: [],
  campusTeamIds: [],
  departmentNames: [],
  departmentTeamIds: [],
  email: "admin@example.com",
  managedCampuses: [],
  managedCampusIds: [],
  name: "Admin",
  resolvedCampusIds: [],
  resolvedDepartmentIds: [],
  roles: ["globaladmin"],
  userId: "admin-1",
};

let tables: Record<string, unknown[]> = {};
const readTables: string[] = [];
const db = {
  listRows: mock((_database: string, table: string) => {
    readTables.push(table);
    const rows = tables[table] ?? [];
    return Promise.resolve({ rows, total: rows.length });
  }),
};

mock.module("@repo/api/server", () => ({
  createAdminClient: mock(async () => ({ db, messaging: {}, users: {} })),
  createSessionClient: mock(async () => ({ db })),
}));
const actualAuthorization = await import("@/lib/authorization");
mock.module("@/lib/authorization", () => ({
  ...actualAuthorization,
  requireAuth: mock(async () => ctx),
  requireNavAccess: mock(async () => ctx),
}));
mock.module("next/cache", () => ({
  revalidatePath: mock(() => undefined),
  unstable_cache: (fn: unknown) => fn,
}));
const actualNavigation = await import("next/navigation");
mock.module("next/navigation", () => ({
  ...actualNavigation,
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
mock.module("next/link", () => ({
  default: ({
    children,
    ...props
  }: {
    children: ReactNode;
  } & Record<string, unknown>) => createElement("a", props, children),
}));
const actualIntl = await import("next-intl/server");
mock.module("next-intl/server", () => ({
  ...actualIntl,
  getLocale: () => Promise.resolve("no"),
  getTranslations: (namespace: string) =>
    Promise.resolve((key: string) => `${namespace}.${key}`),
}));

const { default: EventRsvpsPage } = await import("./page");
const { default: OldSegmentsPage } = await import("../segments/page");

const event = {
  $id: "e1",
  campus: { $id: "2" },
  campus_id: "2",
  department: null,
  slug: "autumn-party",
  status: "published",
};

beforeEach(() => {
  readTables.length = 0;
  tables = {
    content_translations: [
      { locale: "en", title: "Autumn party" },
      { locale: "no", title: "Høstfest" },
    ],
    event_rsvps: [
      {
        $id: "r1",
        $updatedAt: "2026-10-20T10:00:00.000Z",
        status: "going",
        user_id: "u1",
      },
    ],
    events: [event],
    user: [{ $id: "u1", email: "kari@bi.no", name: "Kari Nordmann" }],
  };
});

describe("the RSVPs page", () => {
  test("shows the RSVPs on their own page", async () => {
    const html = renderToStaticMarkup(
      await EventRsvpsPage({ params: Promise.resolve({ id: "e1" }) })
    );
    expect(html).toContain("adminPortal.events.rsvps.title");
    expect(html).toContain("Høstfest");
    expect(html).toContain("Kari Nordmann");
    expect(html).toContain("1 going · 0 maybe · 0 not going");
    expect(html).toContain('href="/events/e1"');
  });

  test("an event outside the caller's reach is not found, and no RSVPs are read", async () => {
    tables.events = [];
    await expect(
      EventRsvpsPage({ params: Promise.resolve({ id: "e1" }) })
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(readTables).not.toContain("event_rsvps");
  });
});

describe("the old logistics link", () => {
  test("goes to the RSVPs page", async () => {
    await expect(
      OldSegmentsPage({ params: Promise.resolve({ id: "e1" }) })
    ).rejects.toThrow("NEXT_REDIRECT /events/e1/rsvps");
    expect(readTables).toHaveLength(0);
  });
});
