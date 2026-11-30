import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { UserAuthContext } from "@/lib/authorization";
import { createFakeTablesDb, type FakeRow } from "@/test/fake-tables-db";

mock.module("server-only", () => ({}));

const fake = createFakeTablesDb();
mock.module("@repo/api/server", () => ({
  createAdminClient: mock(async () => ({ db: fake.db })),
}));
mock.module("next/cache", () => ({
  revalidatePath: mock(() => undefined),
  revalidateTag: mock(() => undefined),
  unstable_cache:
    (fn: (...args: unknown[]) => unknown) =>
    (...args: unknown[]) =>
      fn(...args),
}));

interface TranslateInput {
  contentType: string;
  fields: { format: string; key: string; value: string }[];
  sourceLocale: string;
  targetLocale: string;
}

/** Background work `after()` would run once the response is sent. */
const background: (() => Promise<void>)[] = [];
const scheduleContentTranslation = mock(
  ({ enabled, task }: { enabled: boolean; task: () => Promise<void> }) => {
    if (!enabled) {
      return false;
    }
    background.push(task);
    return true;
  }
);
/** A pretend translation: the text with the target language in front. */
const pretendTranslation = async (input: TranslateInput) =>
  Object.fromEntries(
    input.fields.map((field) => [
      field.key,
      field.value ? `[${input.targetLocale}] ${field.value}` : "",
    ])
  );
const translateContentFields = mock(
  async (input: TranslateInput): Promise<Record<string, string>> =>
    await pretendTranslation(input)
);
mock.module("@/lib/content-translation.server", () => ({
  scheduleContentTranslation,
  translateContentFields,
}));

async function runBackground(): Promise<void> {
  while (background.length > 0) {
    await background.shift()?.();
  }
}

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
  deleteContent,
  listContent,
  listPreviewChoices,
  moveContent,
  previewParticipantView,
  saveContent,
  setChecklistSwitch,
} = await import("./big-event-content");

const EVENTS = "big_events";
const CONTENT = "big_event_content";

/** A National big event: campus admins see it but can't change its settings. */
const bigEvent: FakeRow = {
  $id: "b1",
  campus_id: "5",
  department_id: null,
  ends_at: "2027-01-27T17:00:00.000+00:00",
  name_no: "Winter Games 2027",
  slug: "winter-games-2027",
  starts_at: "2027-01-24T07:00:00.000+00:00",
  status: "published",
};

function item(id: string, fields: Record<string, unknown> = {}): FakeRow {
  return {
    $id: id,
    auto_lang: null,
    big_event_id: "b1",
    body_en: null,
    body_no: null,
    email: null,
    emergency: false,
    ends_at: null,
    kind: "checklist",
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
    updated_by: null,
    url: null,
    ...fields,
  };
}

function seed(rows: FakeRow[] = []): void {
  fake.reset({
    [CONTENT]: rows,
    [EVENTS]: [bigEvent, { ...bigEvent, $id: "b2", slug: "other" }],
  });
}

function row(id: string): FakeRow | undefined {
  return fake.rows(CONTENT).find((candidate) => candidate.$id === id);
}

/** Saves and answers the new or saved id; fails the test on a refusal. */
async function saved(input: Parameters<typeof saveContent>[1]) {
  const result = await saveContent("b1", input);
  if (!result.ok) {
    throw new Error(`saveContent refused: ${result.error}`);
  }
  return result.id;
}

beforeEach(() => {
  currentCtx = globalAdmin;
  seed();
  background.length = 0;
  scheduleContentTranslation.mockClear();
  translateContentFields.mockReset();
  translateContentFields.mockImplementation(pretendTranslation);
  logAuditEvent.mockClear();
});

describe("access (C12)", () => {
  test("campus admins without settings access can read but not save", async () => {
    seed([
      item("c1", { sort: 0, title_no: "Pass" }),
      item("c2", { sort: 1, title_no: "Billett" }),
    ]);
    currentCtx = bergenAdmin;

    const listed = await listContent("b1");
    expect(listed.ok).toBeTrue();
    expect(listed.ok && listed.canEdit).toBeFalse();
    expect(listed.ok && listed.items.map((entry) => entry.id)).toEqual([
      "c1",
      "c2",
    ]);

    expect(
      await saveContent("b1", { kind: "checklist", lang: "no", title: "Ny" })
    ).toEqual({ error: "no_access", ok: false });
    expect(
      await saveContent("b1", {
        id: "c1",
        kind: "checklist",
        lang: "no",
        title: "Endret",
      })
    ).toEqual({ error: "no_access", ok: false });
    expect(await deleteContent("c1")).toEqual({
      error: "no_access",
      ok: false,
    });
    expect(await moveContent("c2", "up")).toEqual({
      error: "no_access",
      ok: false,
    });

    expect(fake.rows(CONTENT).map((entry) => [entry.$id, entry.sort])).toEqual([
      ["c1", 0],
      ["c2", 1],
    ]);
    expect(row("c1")?.title_no).toBe("Pass");
    expect(fake.db.createRow).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  test("someone without access to the big event can't even read", async () => {
    currentCtx = nobody;
    expect(await listContent("b1")).toEqual({ error: "no_access", ok: false });
  });

  test("global admins may edit", async () => {
    const listed = await listContent("b1");
    expect(listed.ok && listed.canEdit).toBeTrue();
  });
});

describe("listContent", () => {
  test("programme by time, the rest by order, without internal fields", async () => {
    seed([
      item("p-late", {
        kind: "programme",
        sort: 0,
        starts_at: "2027-01-25T18:00:00.000+00:00",
        title_no: "Fest",
      }),
      item("p-early", {
        kind: "programme",
        sort: 5,
        starts_at: "2027-01-24T08:00:00.000+00:00",
        title_no: "Frokost",
      }),
      item("l2", { kind: "link", sort: 2, url: "https://b.no" }),
      item("l1", { kind: "link", sort: 1, url: "https://a.no" }),
      item("other", { big_event_id: "b2", title_no: "Ikke vår" }),
      item("x", { title_no: "Pass", updated_by: "admin-9" }),
    ]);

    const listed = await listContent("b1");
    if (!listed.ok) {
      throw new Error("expected the list");
    }
    expect(listed.items.map((entry) => entry.id)).toEqual([
      "p-early",
      "p-late",
      "x",
      "l1",
      "l2",
    ]);
    const checklist = listed.items.find((entry) => entry.id === "x");
    expect(checklist).not.toHaveProperty("updated_by");
    expect(checklist).not.toHaveProperty("$id");
    expect(checklist).not.toHaveProperty("big_event_id");
    expect(checklist).toMatchObject({
      auto_lang: null,
      kind: "checklist",
      title_no: "Pass",
    });
  });
});

describe("saveContent", () => {
  test("a new item goes last in its kind", async () => {
    seed([
      item("c1", { sort: 4 }),
      item("l1", { kind: "link", sort: 9, url: "https://a.no" }),
    ]);

    const id = await saved({ kind: "checklist", lang: "no", title: "Pass" });

    expect(row(id)).toMatchObject({
      big_event_id: "b1",
      kind: "checklist",
      sort: 5,
      title_no: "Pass",
      updated_by: "admin-1",
    });
    expect(logAuditEvent).toHaveBeenCalledWith(
      globalAdmin,
      "big_event.content.save",
      {
        payload: { big_event_id: "b1", created: true, kind: "checklist" },
        resourceId: id,
        resourceType: "big_event_content",
      }
    );
  });

  test("saving info html sanitizes it", async () => {
    const id = await saved({
      body: [
        '<p onclick="steal()">Hei<script>alert(1)</script></p>',
        '<a href="javascript:alert(1)">klikk</a>',
        '<img src="http://plain.example/a.png">',
        '<img src="https://cdn.example/b.png" onerror="steal()">',
      ].join(""),
      kind: "info",
      lang: "no",
      title: "Praktisk",
    });

    const body = String(row(id)?.body_no);
    expect(body).toContain("<p>Hei</p>");
    expect(body).toContain('<img src="https://cdn.example/b.png" />');
    for (const unsafe of [
      "script",
      "onclick",
      "onerror",
      "javascript:",
      "http://plain",
    ]) {
      expect(body).not.toContain(unsafe);
    }

    // The machine translation is HTML from the model: sanitized too.
    translateContentFields.mockImplementation(async () => ({
      body: '<p>Hi</p><img src="x" onerror="steal()"><script>bad()</script>',
      title: "Practical",
    }));
    await runBackground();
    expect(row(id)?.body_en).toBe("<p>Hi</p>");
    expect(translateContentFields.mock.calls[0]?.[0].fields).toEqual([
      { format: "plain", key: "title", value: "Praktisk" },
      { format: "html", key: "body", value: body },
    ]);
  });

  test("link urls may be web, mailto or tel links, never script", async () => {
    for (const url of [
      "https://biso.no/wg",
      "mailto:wg@biso.no",
      "tel:+4712345678",
    ]) {
      const result = await saveContent("b1", {
        kind: "link",
        lang: "no",
        title: "Lenke",
        url,
      });
      expect(result.ok).toBeTrue();
    }
    for (const url of ["javascript:alert(1)", "ftp://biso.no", "biso.no"]) {
      expect(
        await saveContent("b1", { kind: "link", lang: "no", title: "", url })
      ).toEqual({ error: "invalid", ok: false });
    }
  });

  test("programme end before start is refused", async () => {
    const programme = {
      kind: "programme",
      lang: "no",
      starts_at: "2027-01-24T18:00:00.000Z",
      title: "Middag",
    } as const;

    for (const endsAt of [
      "2027-01-24T17:00:00.000Z",
      "2027-01-24T18:00:00.000Z",
    ]) {
      expect(
        await saveContent("b1", { ...programme, ends_at: endsAt })
      ).toEqual({ error: "invalid", ok: false });
    }
    expect(
      await saveContent("b1", { ...programme, starts_at: "tomorrow" })
    ).toEqual({ error: "invalid", ok: false });
    expect(fake.rows(CONTENT)).toHaveLength(0);

    const id = await saved({
      ...programme,
      ends_at: "2027-01-24T20:00:00.000Z",
      place: "Hotellet",
    });
    expect(row(id)).toMatchObject({
      ends_at: "2027-01-24T20:00:00.000Z",
      place_no: "Hotellet",
      starts_at: "2027-01-24T18:00:00.000Z",
    });
  });

  test("an item of another big event, or another kind, can't be saved through this one", async () => {
    seed([
      item("theirs", { big_event_id: "b2", title_no: "Ikke vår" }),
      item("c1", { title_no: "Pass" }),
    ]);

    expect(
      await saveContent("b1", {
        id: "theirs",
        kind: "checklist",
        lang: "no",
        title: "Min nå",
      })
    ).toEqual({ error: "not_found", ok: false });
    expect(
      await saveContent("b1", {
        id: "missing",
        kind: "checklist",
        lang: "no",
        title: "Ny",
      })
    ).toEqual({ error: "not_found", ok: false });
    expect(
      await saveContent("b1", {
        id: "c1",
        kind: "link",
        lang: "no",
        title: "Pass",
        url: "https://biso.no",
      })
    ).toEqual({ error: "invalid", ok: false });
    expect(row("theirs")?.title_no).toBe("Ikke vår");
    expect(row("c1")?.kind).toBe("checklist");
  });
});

describe("translation (C2)", () => {
  test("the other language is filled in the background only when empty or machine-filled", async () => {
    // Empty: filled after the response, and marked as machine-filled.
    const id = await saved({
      kind: "checklist",
      lang: "no",
      title: "Ta med pass",
    });
    expect(row(id)).toMatchObject({ auto_lang: null, title_en: null });
    await runBackground();
    expect(translateContentFields).toHaveBeenCalledTimes(1);
    expect(translateContentFields.mock.calls[0]?.[0]).toEqual({
      contentType: "big_event_content",
      fields: [{ format: "plain", key: "title", value: "Ta med pass" }],
      sourceLocale: "no",
      targetLocale: "en",
    });
    expect(row(id)).toMatchObject({
      auto_lang: "en",
      title_en: "[en] Ta med pass",
    });

    // Machine-filled: a new text is translated again.
    await saved({
      id,
      kind: "checklist",
      lang: "no",
      title: "Ta med pass og visum",
    });
    await runBackground();
    expect(row(id)).toMatchObject({
      auto_lang: "en",
      title_en: "[en] Ta med pass og visum",
    });

    // Written by hand: left alone.
    seed([
      item("hand", {
        title_en: "Bring your passport",
        title_no: "Ta med pass",
      }),
    ]);
    translateContentFields.mockClear();
    await saved({ id: "hand", kind: "checklist", lang: "no", title: "Pass!" });
    await runBackground();
    expect(translateContentFields).not.toHaveBeenCalled();
    expect(row("hand")).toMatchObject({
      auto_lang: null,
      title_en: "Bring your passport",
      title_no: "Pass!",
    });
  });

  test("names, phones, emails and links never go to the translation", async () => {
    await saved({
      email: "kari@biso.no",
      emergency: true,
      kind: "contact",
      lang: "en",
      name: "Kari Nordmann",
      phone: "+47 123 45 678",
      title: "Trip leader",
    });
    await saved({
      kind: "link",
      lang: "en",
      title: "Tickets",
      url: "https://biso.no/tickets",
    });
    await runBackground();

    const sent = JSON.stringify(translateContentFields.mock.calls);
    expect(sent).toContain("Trip leader");
    expect(sent).toContain("Tickets");
    for (const secret of [
      "Kari",
      "123 45",
      "kari@biso.no",
      "biso.no/tickets",
    ]) {
      expect(sent).not.toContain(secret);
    }
    const contact = fake
      .rows(CONTENT)
      .find((entry) => entry.kind === "contact");
    expect(contact).toMatchObject({
      auto_lang: "no",
      email: "kari@biso.no",
      emergency: true,
      name: "Kari Nordmann",
      phone: "+47 123 45 678",
      title_en: "Trip leader",
      title_no: "[no] Trip leader",
    });
  });

  test("a hand edit of the machine language stops later overwrites", async () => {
    seed([
      item("c1", {
        auto_lang: "en",
        title_en: "[en] Ta med pass",
        title_no: "Ta med pass",
      }),
    ]);

    // The organizer fixes the English in "Other language".
    await saved({
      id: "c1",
      kind: "checklist",
      lang: "no",
      other: { title: "Bring your passport" },
      title: "Ta med pass",
    });
    expect(row("c1")).toMatchObject({
      auto_lang: null,
      title_en: "Bring your passport",
    });

    // A later Norwegian change no longer touches the English.
    await saved({
      id: "c1",
      kind: "checklist",
      lang: "no",
      title: "Ta med pass og visum",
    });
    await runBackground();
    expect(translateContentFields).not.toHaveBeenCalled();
    expect(row("c1")).toMatchObject({
      auto_lang: null,
      title_en: "Bring your passport",
      title_no: "Ta med pass og visum",
    });
  });

  test("a save in the machine language clears the mark", async () => {
    seed([
      item("c1", {
        auto_lang: "en",
        title_en: "[en] Ta med pass",
        title_no: "Ta med pass",
      }),
    ]);

    await saved({
      id: "c1",
      kind: "checklist",
      lang: "en",
      title: "Passport!",
    });
    await runBackground();

    expect(translateContentFields).not.toHaveBeenCalled();
    expect(row("c1")).toMatchObject({
      auto_lang: null,
      title_en: "Passport!",
      title_no: "Ta med pass",
    });
  });

  test("a time-only edit during a background fill keeps the machine mark", async () => {
    const id = await saved({
      kind: "programme",
      lang: "no",
      starts_at: "2027-01-24T18:00:00.000Z",
      title: "Middag",
    });
    // The edit reads the row before the fill lands, and writes after it.
    let filled = false;
    fake.setBeforeWrite(async (write) => {
      if (!filled && write.kind === "update" && write.rowId === id) {
        filled = true;
        await runBackground();
      }
    });
    await saved({
      id,
      kind: "programme",
      lang: "no",
      starts_at: "2027-01-24T19:00:00.000Z",
      title: "Middag",
    });

    expect(row(id)).toMatchObject({
      auto_lang: "en",
      starts_at: "2027-01-24T19:00:00.000Z",
      title_en: "[en] Middag",
      title_no: "Middag",
    });
  });

  test("a source changed during translation isn't overwritten", async () => {
    const id = await saved({
      kind: "checklist",
      lang: "no",
      title: "Ta med pass",
    });
    translateContentFields.mockImplementationOnce(() => {
      // Another save lands while the model is still answering.
      Object.assign(row(id) ?? {}, { title_no: "Ta med visum" });
      return Promise.resolve({ title: "Bring your passport" });
    });

    await runBackground();

    expect(row(id)).toMatchObject({
      auto_lang: null,
      title_en: null,
      title_no: "Ta med visum",
    });
  });

  test("an other language written by hand during translation isn't overwritten", async () => {
    const id = await saved({
      kind: "checklist",
      lang: "no",
      title: "Ta med pass",
    });
    translateContentFields.mockImplementationOnce(() => {
      Object.assign(row(id) ?? {}, { title_en: "Passport, please" });
      return Promise.resolve({ title: "Bring your passport" });
    });

    await runBackground();

    expect(row(id)).toMatchObject({
      auto_lang: null,
      title_en: "Passport, please",
    });
  });
});

describe("deleteContent", () => {
  test("removes the item and logs ids only", async () => {
    seed([item("c1", { title_no: "Pass" })]);

    expect(await deleteContent("c1")).toEqual({ ok: true });
    expect(row("c1")).toBeUndefined();
    expect(logAuditEvent).toHaveBeenCalledWith(
      globalAdmin,
      "big_event.content.delete",
      {
        payload: { big_event_id: "b1", kind: "checklist" },
        resourceId: "c1",
        resourceType: "big_event_content",
      }
    );
    expect(await deleteContent("c1")).toEqual({
      error: "not_found",
      ok: false,
    });
  });
});

describe("moveContent", () => {
  test("move swaps neighbours", async () => {
    seed([
      item("c1", { sort: 0 }),
      item("c2", { sort: 1 }),
      item("c3", { sort: 2 }),
      item("l1", { kind: "link", sort: 1, url: "https://a.no" }),
    ]);

    expect(await moveContent("c3", "up")).toEqual({ ok: true });
    expect(row("c3")?.sort).toBe(1);
    expect(row("c2")?.sort).toBe(2);
    expect(row("c1")?.sort).toBe(0);
    expect(row("l1")?.sort).toBe(1);
    expect(logAuditEvent).toHaveBeenCalledWith(
      globalAdmin,
      "big_event.content.move",
      {
        payload: { big_event_id: "b1", direction: "up", kind: "checklist" },
        resourceId: "c3",
        resourceType: "big_event_content",
      }
    );

    // Already first: nothing moves.
    expect(await moveContent("c1", "up")).toEqual({ ok: true });
    expect(fake.rows(CONTENT).map((entry) => entry.sort)).toEqual([0, 2, 1, 1]);

    expect(await moveContent("c1", "down")).toEqual({ ok: true });
    expect(row("c1")?.sort).toBe(1);
    expect(row("c3")?.sort).toBe(0);
  });

  test("programme follows the clock, so it doesn't move", async () => {
    seed([
      item("p1", {
        kind: "programme",
        starts_at: "2027-01-24T08:00:00.000+00:00",
      }),
      item("p2", {
        kind: "programme",
        sort: 1,
        starts_at: "2027-01-24T09:00:00.000+00:00",
      }),
    ]);

    expect(await moveContent("p2", "up")).toEqual({
      error: "invalid",
      ok: false,
    });
    expect(await moveContent("missing", "up")).toEqual({
      error: "not_found",
      ok: false,
    });
  });
});

describe("setChecklistSwitch (C7, ruling R18)", () => {
  function event(id: string): FakeRow | undefined {
    return fake.rows(EVENTS).find((candidate) => candidate.$id === id);
  }

  test("a switch flip doesn't touch any other big-event field", async () => {
    expect(await setChecklistSwitch("b1", "checklist_ticket", false)).toEqual({
      ok: true,
    });

    // Only that one column is written, so a stale page can't put old
    // settings back.
    expect(fake.db.updateRow).toHaveBeenCalledTimes(1);
    expect(fake.db.updateRow.mock.calls[0]?.slice(1)).toEqual([
      EVENTS,
      "b1",
      { checklist_ticket: false },
    ]);
    expect(event("b1")).toEqual({ ...bigEvent, checklist_ticket: false });
    expect(event("b2")).not.toHaveProperty("checklist_ticket");
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    expect(logAuditEvent.mock.calls[0]?.[1]).toBe(
      "big_event.content.checklist_switch"
    );
    expect(logAuditEvent.mock.calls[0]?.[2]).toMatchObject({
      payload: { big_event_id: "b1", key: "checklist_ticket", value: false },
      resourceId: "b1",
    });
  });

  test("a campus admin without settings access gets no_access", async () => {
    currentCtx = bergenAdmin;
    expect(
      await setChecklistSwitch("b1", "checklist_membership", false)
    ).toEqual({ error: "no_access", ok: false });

    currentCtx = nobody;
    expect(
      await setChecklistSwitch("b1", "checklist_membership", false)
    ).toEqual({ error: "not_found", ok: false });

    expect(fake.db.updateRow).not.toHaveBeenCalled();
    expect(event("b1")).not.toHaveProperty("checklist_membership");
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  test("only the two switches, and only on or off, are taken", async () => {
    await expect(
      setChecklistSwitch("b1", "status" as "checklist_ticket", false)
    ).rejects.toThrow();
    await expect(
      setChecklistSwitch("b1", "checklist_ticket", "no" as unknown as boolean)
    ).rejects.toThrow();
    expect(fake.db.updateRow).not.toHaveBeenCalled();
  });
});

describe("preview (D8, C12)", () => {
  const PARTICIPANTS = "big_event_participants";
  const GROUPS = "big_event_groups";
  const MEMBERS = "big_event_group_members";
  /** 12:00 in Oslo, three days before the start. */
  const BEFORE = "2027-01-21T11:00:00.000Z";
  /** 12:00 in Oslo on the last day, two hours before the buses home. */
  const GOING_HOME = "2027-01-27T11:00:00.000Z";

  function person(id: string, first: string, campus: string): FakeRow {
    return {
      $id: id,
      big_event_id: "b1",
      campus_id: campus,
      first_name: first,
      last_name: "Berg",
      membership_valid: true,
      phone: "+47 400 00 000",
      ticket_email: `${id}@example.com`,
      user_id: null,
    };
  }

  function bus(id: string, name: string, campus: string): FakeRow {
    return {
      $id: id,
      big_event_id: "b1",
      campus_id: campus,
      contact_name: null,
      contact_phone: null,
      home_departs_at: "2027-01-27T13:00:00.000+00:00",
      kind: "bus",
      name,
      out_departs_at: "2027-01-24T05:00:00.000+00:00",
      out_meeting_point: "BI Nydalen",
    };
  }

  function member(group: string, participant: string, leg: string | null) {
    return {
      $id: `${group}-${participant}-${leg ?? "none"}`,
      big_event_id: "b1",
      group_id: group,
      leg,
      participant_id: participant,
    };
  }

  beforeEach(() => {
    fake.reset({
      [CONTENT]: [item("c1", { title_en: "Bring a sleeping bag" })],
      [EVENTS]: [
        {
          ...bigEvent,
          bus_lists_published_at: "2027-01-10T10:00:00.000+00:00",
          travel_enabled: true,
        },
      ],
      [GROUPS]: [
        bus("bus-bergen", "Bus 2", "2"),
        bus("bus-oslo", "Bus 1", "1"),
        {
          $id: "room-1",
          big_event_id: "b1",
          campus_id: "2",
          kind: "room",
          name: "Room 1",
        },
      ],
      [MEMBERS]: [
        member("bus-bergen", "p-kari", "out"),
        member("bus-bergen", "p-kari", "home"),
        member("room-1", "p-kari", null),
        member("room-1", "p-ingrid", null),
      ],
      [PARTICIPANTS]: [
        person("p-ola", "Ola", "1"),
        person("p-kari", "Kari", "2"),
        person("p-ingrid", "Ingrid", "2"),
      ],
    });
  });

  test("preview as someone on a bus", async () => {
    const before = await previewParticipantView(
      "b1",
      { busId: "bus-bergen" },
      BEFORE,
      "en"
    );
    if (!before.ok) {
      throw new Error(`refused: ${before.error}`);
    }
    // That bus both ways, and nobody's name, room or updates.
    expect(before.view.buses.out?.name).toBe("Bus 2");
    expect(before.view.buses.home?.name).toBe("Bus 2");
    expect(before.view.me.firstName).toBe("");
    expect(before.view.room).toBeNull();
    expect(before.view.updates).toEqual([]);
    expect(before.view.checklist.map((entry) => entry.text)).toContain(
      "Bring a sleeping bag"
    );
    expect(before.view.phase.phase).toBe("before");

    const home = await previewParticipantView(
      "b1",
      { busId: "bus-bergen" },
      GOING_HOME,
      "no"
    );
    expect(home.ok && home.view.phase.phase).toBe("going_home");

    // A campus admin sees only their own campus's buses.
    currentCtx = bergenAdmin;
    expect(
      (
        await previewParticipantView(
          "b1",
          { busId: "bus-bergen" },
          BEFORE,
          "en"
        )
      ).ok
    ).toBeTrue();
    expect(
      await previewParticipantView("b1", { busId: "bus-oslo" }, BEFORE, "en")
    ).toEqual({ error: "no_access", ok: false });
    // A room isn't a bus, and a missing bus is gone.
    expect(
      await previewParticipantView("b1", { busId: "room-1" }, BEFORE, "en")
    ).toEqual({ error: "not_found", ok: false });
    expect(
      await previewParticipantView("b1", { busId: "gone" }, BEFORE, "en")
    ).toEqual({ error: "not_found", ok: false });
    // Previewing writes nothing.
    expect(fake.db.updateRow).not.toHaveBeenCalled();
    expect(fake.db.createRow).not.toHaveBeenCalled();
  });

  test("campus admins can't preview another campus's participant", async () => {
    currentCtx = bergenAdmin;
    expect(
      await previewParticipantView(
        "b1",
        { participantId: "p-ola" },
        BEFORE,
        "en"
      )
    ).toEqual({ error: "no_access", ok: false });

    const kari = await previewParticipantView(
      "b1",
      { participantId: "p-kari" },
      BEFORE,
      "en"
    );
    if (!kari.ok) {
      throw new Error(`refused: ${kari.error}`);
    }
    expect(kari.view.me.firstName).toBe("Kari");
    expect(kari.view.room?.roommates).toEqual(["Ingrid Berg"]);
    expect(kari.view.buses.home?.name).toBe("Bus 2");

    // "Preview as" offers only the people and buses the caller may see,
    // with names and ids only.
    const choices = await listPreviewChoices("b1");
    expect(choices).toEqual({
      buses: [{ campusId: "2", id: "bus-bergen", name: "Bus 2" }],
      ok: true,
      people: [
        { id: "p-ingrid", name: "Ingrid Berg" },
        { id: "p-kari", name: "Kari Berg" },
      ],
    });

    currentCtx = nobody;
    expect(
      await previewParticipantView(
        "b1",
        { participantId: "p-kari" },
        BEFORE,
        "en"
      )
    ).toEqual({ error: "no_access", ok: false });
    expect(await listPreviewChoices("b1")).toEqual({
      error: "no_access",
      ok: false,
    });
  });

  test("a campus admin never reads names from another campus (R21)", async () => {
    // Rooms can mix campuses: Ola from Oslo shares Kari's room.
    fake.rows(MEMBERS).push(member("room-1", "p-ola", null));

    currentCtx = bergenAdmin;
    const limited = await previewParticipantView(
      "b1",
      { participantId: "p-kari" },
      BEFORE,
      "en"
    );
    expect(limited.ok && limited.view.room?.roommates).toEqual([
      "Ingrid Berg",
      "Someone from another campus",
    ]);
    expect(JSON.stringify(limited)).not.toContain("Ola");
    const norwegian = await previewParticipantView(
      "b1",
      { participantId: "p-kari" },
      BEFORE,
      "no"
    );
    expect(norwegian.ok && norwegian.view.room?.roommates).toContain(
      "En fra en annen campus"
    );

    currentCtx = globalAdmin;
    const full = await previewParticipantView(
      "b1",
      { participantId: "p-kari" },
      BEFORE,
      "en"
    );
    expect(full.ok && full.view.room?.roommates).toEqual([
      "Ingrid Berg",
      "Ola Berg",
    ]);
  });

  test("a person of another big event, or a bad moment, is refused", async () => {
    fake
      .rows(PARTICIPANTS)
      .push({ ...person("p-x", "Xena", "2"), big_event_id: "b2" });
    expect(
      await previewParticipantView("b1", { participantId: "p-x" }, BEFORE, "en")
    ).toEqual({ error: "not_found", ok: false });
    expect(
      await previewParticipantView(
        "b1",
        { participantId: "p-kari" },
        "soon",
        "en"
      )
    ).toEqual({ error: "invalid", ok: false });
    expect(
      await previewParticipantView(
        "b1",
        { participantId: "p-kari" },
        BEFORE,
        "de" as "en"
      )
    ).toEqual({ error: "invalid", ok: false });
  });

  test("'Preview as' reaches every person the caller may see (R23)", async () => {
    // A board must find any of ~800 people, not just the first 200.
    const many = Array.from({ length: 450 }, (_, index) =>
      person(`p-${String(index).padStart(3, "0")}`, `Per${index}`, "2")
    );
    fake.rows(PARTICIPANTS).push(...many);

    const all = await listPreviewChoices("b1");
    expect(all.ok && all.people).toHaveLength(453);
    expect(all).not.toHaveProperty("capped");
    expect(all.ok && all.people.map((entry) => entry.id)).toContain("p-449");

    // A campus admin still gets their own campus only, all of it.
    currentCtx = bergenAdmin;
    const bergen = await listPreviewChoices("b1");
    expect(bergen.ok && bergen.people).toHaveLength(452);
    expect(bergen.ok && bergen.people.map((entry) => entry.id)).not.toContain(
      "p-ola"
    );
    // Only ids and names reach the page.
    expect(bergen.ok && bergen.people[0]).toEqual({
      id: expect.any(String),
      name: expect.any(String),
    });
  });

  test("buses aren't offered when the big event has no travel", async () => {
    const [event] = fake.rows(EVENTS);
    Object.assign(event ?? {}, { travel_enabled: false });
    const choices = await listPreviewChoices("b1");
    expect(choices.ok && choices.buses).toEqual([]);
    expect(choices.ok && choices.people.map((entry) => entry.name)).toEqual([
      "Ingrid Berg",
      "Kari Berg",
      "Ola Berg",
    ]);
  });
});
