import { describe, expect, test } from "bun:test";
import { Query } from "@repo/api";
import type { UserAuthContext } from "@/lib/authorization";
import { NATIONAL_CAMPUS_ID, withNationalEventScope } from "@/lib/event-scope";
import { NO_MATCH_FILTER } from "@/lib/utils/authorization";
import {
  type BigEventAccess,
  bigEventAccess,
  canCreateBigEvent,
  canEditBigEventSettings,
  canGrantEveryBus,
  canManageCheckinGrant,
  canManageGroup,
  canManageMessage,
  canSeeCheckinGrant,
  canSeeGroup,
  canSeeMessage,
  canSeeParticipant,
  manageableGroupCampuses,
  messageCampusIds,
  nameCampusFilter,
  participantCampusFilter,
  visibleBigEventFilters,
} from "./access";

const OSLO = "1";
const BERGEN = "2";

const baseCtx: UserAuthContext = {
  campusNames: [],
  campusTeamIds: [],
  departmentNames: [],
  departmentTeamIds: [],
  email: null,
  managedCampusIds: [],
  managedCampuses: [],
  name: null,
  resolvedCampusIds: [],
  resolvedDepartmentIds: [],
  roles: [],
  userId: "u1",
};

const globalAdmin: UserAuthContext = { ...baseCtx, roles: ["globaladmin"] };
const bergenAdmin: UserAuthContext = {
  ...baseCtx,
  managedCampusIds: [BERGEN],
  roles: ["campusadmin"],
};
const deptMember: UserAuthContext = {
  ...baseCtx,
  resolvedDepartmentIds: ["dept-1"],
};

const winterGames = { campus_id: NATIONAL_CAMPUS_ID, department_id: "dept-1" };
const nationalNoDept = { campus_id: NATIONAL_CAMPUS_ID, department_id: null };
const osloEvent = { campus_id: OSLO, department_id: null };
const bergenEvent = { campus_id: BERGEN, department_id: null };

describe("bigEventAccess", () => {
  test("global admin has full access to every big event", () => {
    expect(bigEventAccess(globalAdmin, osloEvent)).toEqual({ level: "full" });
    expect(bigEventAccess(globalAdmin, winterGames)).toEqual({ level: "full" });
  });

  test("owning department member has full access", () => {
    expect(bigEventAccess(deptMember, winterGames)).toEqual({ level: "full" });
  });

  test("department member of another department has no access", () => {
    expect(
      bigEventAccess(
        { ...deptMember, resolvedDepartmentIds: ["dept-2"] },
        winterGames
      )
    ).toBeNull();
  });

  test("campus admin gets campus-level access to a big event on a campus they manage", () => {
    expect(bigEventAccess(bergenAdmin, bergenEvent)).toEqual({
      campusIds: [BERGEN],
      canEditSettings: true,
      level: "campus",
    });
  });

  test("campus admin has no access to another campus's big event", () => {
    expect(bigEventAccess(bergenAdmin, osloEvent)).toBeNull();
  });

  test("campus admin gets campus-level access to a National big event", () => {
    expect(bigEventAccess(bergenAdmin, nationalNoDept)).toEqual({
      campusIds: [BERGEN],
      canEditSettings: false,
      level: "campus",
    });
  });

  test("full wins when several rules apply", () => {
    const both = { ...bergenAdmin, resolvedDepartmentIds: ["dept-1"] };
    expect(bigEventAccess(both, winterGames)).toEqual({ level: "full" });
  });

  test("a user with no role or department gets null", () => {
    expect(bigEventAccess(baseCtx, osloEvent)).toBeNull();
    expect(bigEventAccess(baseCtx, nationalNoDept)).toBeNull();
  });

  test("a department member with a null department_id event gets null", () => {
    expect(bigEventAccess(deptMember, nationalNoDept)).toBeNull();
  });
});

describe("canCreateBigEvent", () => {
  test("global admin may create on any campus", () => {
    expect(canCreateBigEvent(globalAdmin, OSLO)).toBe(true);
    expect(canCreateBigEvent(globalAdmin, NATIONAL_CAMPUS_ID)).toBe(true);
  });

  test("campus admin may create only on a managed non-National campus", () => {
    expect(canCreateBigEvent(bergenAdmin, BERGEN)).toBe(true);
    expect(canCreateBigEvent(bergenAdmin, OSLO)).toBe(false);
    const withNational = {
      ...bergenAdmin,
      managedCampusIds: [BERGEN, NATIONAL_CAMPUS_ID],
    };
    expect(canCreateBigEvent(withNational, NATIONAL_CAMPUS_ID)).toBe(false);
  });

  test("department members and others may not create", () => {
    expect(canCreateBigEvent(deptMember, OSLO)).toBe(false);
    expect(canCreateBigEvent(baseCtx, OSLO)).toBe(false);
  });
});

describe("canEditBigEventSettings", () => {
  test("only full access may edit settings", () => {
    expect(canEditBigEventSettings({ level: "full" })).toBe(true);
    expect(
      canEditBigEventSettings({
        campusIds: [BERGEN],
        canEditSettings: false,
        level: "campus",
      })
    ).toBe(false);
    expect(
      canEditBigEventSettings({
        campusIds: [BERGEN],
        canEditSettings: true,
        level: "campus",
      })
    ).toBe(true);
    expect(canEditBigEventSettings(null)).toBe(false);
  });
});

describe("visibleBigEventFilters", () => {
  test("global admin sees everything", () => {
    expect(visibleBigEventFilters(globalAdmin)).toEqual([]);
  });

  test("global admin with an active campus filters to it", () => {
    expect(
      visibleBigEventFilters({ ...globalAdmin, activeCampusId: OSLO })
    ).toEqual([Query.equal("campus_id", [OSLO])]);
  });

  test("campus admin sees managed campuses plus National", () => {
    expect(visibleBigEventFilters(bergenAdmin)).toEqual([
      Query.equal("campus_id", [BERGEN, NATIONAL_CAMPUS_ID]),
    ]);
  });

  test("department member sees their departments' big events", () => {
    expect(visibleBigEventFilters(deptMember)).toEqual([
      Query.equal("department_id", ["dept-1"]),
    ]);
  });

  test("campus admin who is also a department member ORs both reaches", () => {
    const both = { ...bergenAdmin, resolvedDepartmentIds: ["dept-1"] };
    expect(visibleBigEventFilters(both)).toEqual([
      Query.or([
        Query.equal("campus_id", [BERGEN, NATIONAL_CAMPUS_ID]),
        Query.equal("department_id", ["dept-1"]),
      ]),
    ]);
  });

  test("a user with neither reach matches nothing", () => {
    expect(visibleBigEventFilters(baseCtx)).toEqual([NO_MATCH_FILTER]);
  });
});

describe("participant visibility", () => {
  test("full access has no participant campus filter", () => {
    expect(participantCampusFilter({ level: "full" })).toEqual([]);
  });

  test("campus access filters participants to the campuses", () => {
    expect(
      participantCampusFilter({
        campusIds: [BERGEN],
        canEditSettings: false,
        level: "campus",
      })
    ).toEqual([Query.equal("campus_id", [BERGEN])]);
  });

  test("no access fails closed", () => {
    expect(participantCampusFilter(null)).toEqual([NO_MATCH_FILTER]);
  });

  test("a Bergen campus admin sees only Bergen participants in Winter Games", () => {
    const access = bigEventAccess(bergenAdmin, nationalNoDept);
    expect(canSeeParticipant(access, { campus_id: BERGEN })).toBe(true);
    expect(canSeeParticipant(access, { campus_id: OSLO })).toBe(false);
  });

  test("nobody but full access sees a participant without a campus", () => {
    expect(canSeeParticipant({ level: "full" }, { campus_id: null })).toBe(
      true
    );
    expect(
      canSeeParticipant(
        { campusIds: [BERGEN], canEditSettings: true, level: "campus" },
        { campus_id: null }
      )
    ).toBe(false);
    expect(canSeeParticipant(null, { campus_id: null })).toBe(false);
    expect(canSeeParticipant(null, { campus_id: BERGEN })).toBe(false);
  });
});

describe("campus admin scoping (R16)", () => {
  test("a Bergen admin on a Bergen big event edits settings but sees only Bergen participants", () => {
    const access = bigEventAccess(bergenAdmin, bergenEvent);
    expect(canEditBigEventSettings(access)).toBe(true);
    expect(canSeeParticipant(access, { campus_id: BERGEN })).toBe(true);
    expect(participantCampusFilter(access)).toEqual([
      Query.equal("campus_id", [BERGEN]),
    ]);
  });

  test("a Bergen admin on a Bergen big event doesn't see an Oslo or a no-campus participant", () => {
    const access = bigEventAccess(bergenAdmin, bergenEvent);
    expect(canSeeParticipant(access, { campus_id: OSLO })).toBe(false);
    expect(canSeeParticipant(access, { campus_id: null })).toBe(false);
  });

  test("a Bergen admin on Winter Games (another board's National event) can't edit settings", () => {
    expect(
      canEditBigEventSettings(bigEventAccess(bergenAdmin, nationalNoDept))
    ).toBe(false);
  });

  test("a campus admin with no managed campuses gets no access", () => {
    const none = { ...bergenAdmin, managedCampusIds: [] };
    expect(bigEventAccess(none, bergenEvent)).toBeNull();
    expect(bigEventAccess(none, nationalNoDept)).toBeNull();
  });

  test("National never appears in campusIds even with withNationalEventScope", () => {
    const widened = withNationalEventScope(bergenAdmin);
    for (const event of [bergenEvent, nationalNoDept]) {
      const access = bigEventAccess(widened, event);
      expect(access?.level).toBe("campus");
      if (access?.level === "campus") {
        expect(access.campusIds).toEqual([BERGEN]);
      }
    }
  });

  test("participantCampusFilter never builds an empty equal", () => {
    expect(
      participantCampusFilter({
        campusIds: [],
        canEditSettings: true,
        level: "campus",
      })
    ).toEqual([NO_MATCH_FILTER]);
  });
});

describe("canSeeGroup (C12)", () => {
  const bergenAccess: BigEventAccess = {
    campusIds: [BERGEN],
    canEditSettings: false,
    level: "campus",
  };

  test("campus admins see only their own campus's buses", () => {
    expect(canSeeGroup(bergenAccess, { campus_id: BERGEN })).toBe(true);
    expect(canSeeGroup(bergenAccess, { campus_id: OSLO })).toBe(false);
    expect(canSeeGroup(bergenAccess, { campus_id: null })).toBe(false);
    expect(canSeeGroup({ level: "full" }, { campus_id: OSLO })).toBe(true);
    expect(canSeeGroup(null, { campus_id: BERGEN })).toBe(false);
  });
});

describe("nameCampusFilter (R21)", () => {
  test("full access names everyone; campus access only its own campuses", () => {
    expect(nameCampusFilter({ level: "full" })).toBeNull();
    expect(
      nameCampusFilter({
        campusIds: [BERGEN],
        canEditSettings: true,
        level: "campus",
      })
    ).toEqual([BERGEN]);
    expect(nameCampusFilter(null)).toEqual([]);
  });
});

describe("canManageGroup (N8)", () => {
  const bergenAccess: BigEventAccess = {
    campusIds: [BERGEN],
    canEditSettings: false,
    level: "campus",
  };

  test("full access manages every group, with or without a campus", () => {
    expect(canManageGroup({ level: "full" }, { campus_id: OSLO })).toBe(true);
    expect(
      canManageGroup({ level: "full" }, { campus_id: NATIONAL_CAMPUS_ID })
    ).toBe(true);
    expect(canManageGroup({ level: "full" }, { campus_id: null })).toBe(true);
  });

  test("a campus admin manages groups on their own campus", () => {
    expect(canManageGroup(bergenAccess, { campus_id: BERGEN })).toBe(true);
  });

  test("a campus admin can't manage another campus's group", () => {
    expect(canManageGroup(bergenAccess, { campus_id: OSLO })).toBe(false);
    expect(
      canManageGroup(bergenAccess, { campus_id: NATIONAL_CAMPUS_ID })
    ).toBe(false);
  });

  test("a group with no campus is for full access only", () => {
    expect(canManageGroup(bergenAccess, { campus_id: null })).toBe(false);
    expect(canManageGroup(null, { campus_id: null })).toBe(false);
    expect(canManageGroup(null, { campus_id: BERGEN })).toBe(false);
  });
});

describe("manageableGroupCampuses (R6)", () => {
  test("full access on a National event offers every campus, National last", () => {
    expect(
      manageableGroupCampuses(
        { level: "full" },
        { campus_id: NATIONAL_CAMPUS_ID }
      )
    ).toEqual(["1", "2", "3", "4", NATIONAL_CAMPUS_ID]);
  });

  test("full access on a campus event offers that campus", () => {
    expect(manageableGroupCampuses({ level: "full" }, osloEvent)).toEqual([
      OSLO,
    ]);
  });

  test("campus access offers its own campuses, never National", () => {
    const access = bigEventAccess(bergenAdmin, nationalNoDept);
    expect(manageableGroupCampuses(access, nationalNoDept)).toEqual([BERGEN]);
    expect(manageableGroupCampuses(null, nationalNoDept)).toEqual([]);
  });
});

describe("messages (R22)", () => {
  const bergenAccess = {
    campusIds: [BERGEN],
    canEditSettings: true,
    level: "campus" as const,
  };
  const both = { ...bergenAccess, campusIds: [OSLO, BERGEN] };

  test("a message reaches the sender's scope: every campus for full access", () => {
    expect(messageCampusIds({ level: "full" })).toEqual([]);
    expect(messageCampusIds(both)).toEqual([OSLO, BERGEN]);
  });

  test("campus admins see their campuses' messages and organisation-wide ones", () => {
    expect(canSeeMessage(bergenAccess, { campus_ids: [BERGEN] })).toBe(true);
    expect(canSeeMessage(bergenAccess, { campus_ids: [OSLO, BERGEN] })).toBe(
      true
    );
    expect(canSeeMessage(bergenAccess, { campus_ids: [] })).toBe(true);
    expect(canSeeMessage(bergenAccess, { campus_ids: null })).toBe(true);
    expect(canSeeMessage(bergenAccess, { campus_ids: [OSLO] })).toBe(false);
    expect(canSeeMessage({ level: "full" }, { campus_ids: [OSLO] })).toBe(true);
    expect(canSeeMessage(null, { campus_ids: [] })).toBe(false);
  });

  test("campus admins manage only messages limited to their own campuses", () => {
    expect(canManageMessage(bergenAccess, { campus_ids: [BERGEN] })).toBe(true);
    expect(canManageMessage(both, { campus_ids: [BERGEN] })).toBe(true);
    expect(canManageMessage(bergenAccess, { campus_ids: [OSLO, BERGEN] })).toBe(
      false
    );
    expect(canManageMessage(bergenAccess, { campus_ids: [] })).toBe(false);
    expect(canManageMessage({ level: "full" }, { campus_ids: [] })).toBe(true);
    expect(canManageMessage(null, { campus_ids: [BERGEN] })).toBe(false);
  });
});

describe("check-in grants (K7)", () => {
  const bergenEditor: BigEventAccess = {
    campusIds: [BERGEN],
    canEditSettings: true,
    level: "campus",
  };
  const bergenViewer: BigEventAccess = {
    ...bergenEditor,
    canEditSettings: false,
  };
  const buses = new Map([
    ["b-bergen", { campus_id: BERGEN }],
    ["b-oslo", { campus_id: OSLO }],
  ]);

  test("only full access gives every bus", () => {
    expect(canGrantEveryBus({ level: "full" })).toBe(true);
    expect(canGrantEveryBus(bergenEditor)).toBe(false);
    expect(canGrantEveryBus(null)).toBe(false);
  });

  test("campus access manages grants naming only its own buses", () => {
    const own = { bus_ids: ["b-bergen"] };
    const mixed = { bus_ids: ["b-bergen", "b-oslo"] };
    const every = { bus_ids: [] };
    expect(canManageCheckinGrant(bergenEditor, own, buses)).toBe(true);
    expect(canManageCheckinGrant(bergenEditor, mixed, buses)).toBe(false);
    expect(canManageCheckinGrant(bergenEditor, every, buses)).toBe(false);
    expect(canManageCheckinGrant(bergenEditor, { bus_ids: null }, buses)).toBe(
      false
    );
    expect(canManageCheckinGrant({ level: "full" }, every, buses)).toBe(true);
    expect(canManageCheckinGrant({ level: "full" }, mixed, buses)).toBe(true);
  });

  test("campus admins manage their own buses' grants without settings rights (R10)", () => {
    // A National big event: no settings rights, still their own buses.
    expect(
      canManageCheckinGrant(bergenViewer, { bus_ids: ["b-bergen"] }, buses)
    ).toBe(true);
    expect(
      canManageCheckinGrant(bergenViewer, { bus_ids: ["b-oslo"] }, buses)
    ).toBe(false);
    expect(canManageCheckinGrant(bergenViewer, { bus_ids: [] }, buses)).toBe(
      false
    );
    expect(canManageCheckinGrant(null, { bus_ids: ["b-bergen"] }, buses)).toBe(
      false
    );
  });

  test("buses no longer on the big event don't count", () => {
    expect(
      canManageCheckinGrant(
        bergenEditor,
        { bus_ids: ["b-bergen", "b-gone"] },
        buses
      )
    ).toBe(true);
    // Nothing left that is theirs: for full access only.
    expect(
      canManageCheckinGrant(bergenEditor, { bus_ids: ["b-gone"] }, buses)
    ).toBe(false);
    expect(
      canManageCheckinGrant({ level: "full" }, { bus_ids: ["b-gone"] }, buses)
    ).toBe(true);
  });

  test("campus admins see grants with one of their buses, and all-bus grants (R11)", () => {
    expect(
      canSeeCheckinGrant(
        bergenViewer,
        { bus_ids: ["b-bergen", "b-oslo"] },
        buses
      )
    ).toBe(true);
    expect(canSeeCheckinGrant(bergenViewer, { bus_ids: [] }, buses)).toBe(true);
    expect(
      canSeeCheckinGrant(bergenViewer, { bus_ids: ["b-oslo"] }, buses)
    ).toBe(false);
    expect(
      canSeeCheckinGrant(bergenViewer, { bus_ids: ["b-gone"] }, buses)
    ).toBe(false);
    expect(
      canSeeCheckinGrant({ level: "full" }, { bus_ids: ["b-oslo"] }, buses)
    ).toBe(true);
    expect(canSeeCheckinGrant(null, { bus_ids: [] }, buses)).toBe(false);
  });
});
