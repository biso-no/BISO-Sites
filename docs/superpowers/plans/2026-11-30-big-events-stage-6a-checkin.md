# Big events — Stage 6a (Bus check-in, Sites) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Helpers scan member passes at the bus door and see answers like "Kari Nordmann, Bus 2 ✓", "Wrong bus. Kari is on Bus 4", "Not on the participant list", on both the way out and the way home. They can tick people by hand and undo a tick. The organizers see a live board ("47/50", who is missing). Helpers get check-in access from the big event, and bus contacts get it automatically. The old event "Groups" feature is retired, and its RSVP panel is kept.

**Architecture:**
- Two new service-only tables: `big_event_checkins`, an append-only log of check-in and undo actions, and `big_event_checkin_grants`.
- One shared core in `packages/shared/big-events/checkin/` (access, scan answer, bus list, tick and undo, board). The apps/api endpoints that the Flutter scanner calls (Stage 6b) and the admin "Innsjekk" tab both use it.
- A scan reads the user id from the member pass code with `verifyMemberPassCode`.

**Tech Stack:** Next.js 16 (admin, api), Appwrite TablesDB via `@repo/api`, vitest (shared, api), bun:test (admin), next-intl.

**Spec:** `docs/superpowers/specs/2026-11-24-big-events-design.md`. D10 and D13 (retire Groups, retention) are binding. D2 and D5 also apply. The Stage 1–5 handovers in `.superpowers/` hold the earlier rulings.

**Stacked on Stage 4** (`feat/big-events-content`, PR #133). The base commit is `d71ceb43`.

## Decisions this plan makes (binding; record as rulings)

- **K1 An append-only check-in log.** `big_event_checkins` rows have:
  - `action` (`check_in` | `undo`) and `method` (`scan` | `manual`);
  - `group_id` (the bus), `leg`, `participant_id`;
  - `by_user_id` (the helper) and `at`.

  A person's state on a leg is their latest row for that leg: checked in, or not. Every scan and tick that changes state is logged with who did it and when (D10). Scans that change nothing (wrong bus, not on the list, already on board, bad pass) are not stored. They show only in the helper's answer.
- **K2 Grants.** `big_event_checkin_grants` rows have:
  - `big_event_id`, `user_id`, `email`, `name`;
  - `bus_ids` (an empty array means every bus of the event);
  - `expires_at` (default: the event's `ends_at` + 1 day);
  - `granted_by`, `revoked_at`, `invited_at`.

  An organizer gives a grant by email, the same way `inviteScanner` does: find or create the account, then send an invite email. A **bus contact whose `contact_user_id` is set** gets access to that bus automatically, worked out at request time and never stored. It lasts until the event's end + 1 day.
- **K3 What a helper may do.** An active grant (or bus contact) for a bus allows the helper to:
  - see that bus's list on both legs: names, ticket phone (tap-to-call, D10) and check-in state;
  - scan for that bus;
  - tick and undo on it.

  Nothing else about anyone.
- **K4 The scan answer** (D10):
  - `verifyMemberPassCode` fails as `malformed` / `bad_signature` → `invalid_pass`; as `stale` / `expired` → `expired_pass`.
  - No participant of this event has that `user_id` → `not_on_list`.
  - No seat on this leg on a bus of their own campus → `no_bus`.
  - A seat on another bus → `wrong_bus` with `busName`.
  - Already checked in on this leg → `already`.
  - Otherwise record a check-in → `ok`.

  Every answer carries `name` (first + last) when the person is known, plus the bus's fresh `{ onBoard, total }`.
- **K5 Bus list** per bus and leg:
  - `{ bus: { id, name, leg, departsAt }, onBoard, total, people: [{ participantId, name, phone, checkedIn, at, method, rodeOut }] }`, sorted with the people not yet on board first, then by name.
  - `rodeOut` is set only on the home leg: true when the person has an active out check-in on any bus (D10: "flags people who rode out but haven't boarded home").
- **K6 The api for the app (Stage 6b).** All endpoints use JWT (Bearer) and `private, no-store`, with CORS, and reuse the member-pass scan rate limit of 60 per minute per caller:
  - `GET /api/big-events/checkin` → `{ events: [{ slug, name, legs: ["out","home"], buses: [{ id, name, campusId, outDepartsAt, homeDepartsAt }] }] }` (only the buses the caller may scan), or `403 {error:"no_access"}`.
  - `GET /api/big-events/checkin/[slug]/buses/[busId]?leg=out|home` → K5.
  - `POST /api/big-events/checkin/[slug]/scan` with body `{ busId, leg, code }` → K4.
  - `POST /api/big-events/checkin/[slug]/tick` with body `{ busId, leg, participantId, undo?: boolean }` → `{ person, onBoard, total }`.
  - Errors: `400 invalid_body`, `401 unauthorized`, `403 no_access` (no active access to that bus), `404 not_found`, `429 rate_limited`.
- **K7 Admin "Innsjekk / Check-in" tab** (after Messages). It has two parts:
  - **Who can check in:** grants with add, resend and revoke, plus the automatic bus contacts shown read-only.
  - **Live board:** every bus and leg with "47/50", the missing names with their phones, and a manual tick and undo. It refreshes every 15 seconds.

  Campus admins see and act only on buses of their own campus (D2). Managing grants needs `canEditBigEventSettings`. Grants limited to buses may only name buses the caller can manage.
- **K8 Retention** (D13): 30 days after the end, delete check-ins and grants, using the existing cleanup budget.
- **K9 Retire the old Groups feature** (D13):
  - Remove the `/events/[id]/segments` page and its studio, form and attendee panel.
  - Remove the actions in `_actions/event-segments.ts`.
  - Remove the composer's "A group from an event" audience: the who-step card, the group picker, `?group=`, and the composer group actions.
  - **Keep the RSVP panel.** It moves to a small `/events/[id]/rsvps` page, and the event dashboard's link points there. `listEventRsvps` moves to `_actions/event-rsvps.ts`.
  - **Keep** the read and dispatch paths for existing `segment` announcements, so history labels still work and an already-scheduled segment send still goes out.
  - **Don't drop tables.** The owner confirms that `event_segments`, `segment_members` and `event_attendees` hold no production data first. `tickster-sync.ts` keeps writing `event_attendees`.

## Global Constraints

- Everything in Stage 1–4's Global Constraints still applies:
  - Use Bun, and reach the backend through `@repo/api`. New tables are service-only.
  - `"use server"` files export only async functions. After touching one, run `bun run build --filter=<app>`.
  - Audit logs record ids and counts only. Admin and student copy has no IDs and no jargon. Every string exists in both `en` and `no`.
  - Never push, deploy, push the schema or write production data.
  - Commits carry the two-line trailer per the contract.
- Access decisions go only through the `apps/admin/src/lib/big-events/access.ts` helpers in admin (R16), and only through the shared check-in access in the api.
- Nobody rides, or is checked in on, another campus's bus (Stage 2 R19/R23).
- Helpers see only the people on buses they may scan. Logs carry ids, never names or phones.
- New tables and columns go in `packages/api/appwrite.config.json` + `packages/shared/big-events/schema.test.ts`. The owner pushes them.

## Review Focus

1. **A student scanned twice, or a pass shown for the second leg.** The second scan on the same leg answers `already` and writes no second row. The way home is separate from the way out. → Task 2 `a second scan on the same leg is already on board`.
2. **A helper whose grant expired, was revoked, or covers only Bus 2, scanning for Bus 3.** The scan is refused with `no_access` and nothing is written. → Task 2 `access follows grants, bus limits, expiry and bus contacts`; Task 3 `refuses a bus the caller can't scan`.
3. **A screenshot of a web pass (stale code) or yesterday's Apple Wallet pass.** The answer is `expired_pass`, never `not_on_list`. → Task 2 `stale and expired passes say so`.
4. **A mistaken tick undone, then the real scan.** The count goes down on undo and back up on the scan, and the log keeps all three rows. → Task 2 `undo then scan counts once`.
5. **A campus admin on a National big event.** The board and the grants show only their campus's buses. → Task 4 `campus admins only see their campus's buses`.

---

### Task 1: Schema and types

**Files:** `packages/api/appwrite.config.json`, `packages/shared/big-events/{tables,types,schema.test}.ts`.

**Produces:**
- Table `big_event_checkins` (service-only):
  - `big_event_id`[36] (required)
  - `group_id`[36] (required)
  - `leg` enum [out, home] (required)
  - `participant_id`[36] (required)
  - `action` enum [check_in, undo] (required)
  - `method` enum [scan, manual] (required)
  - `by_user_id`[36] (required)
  - `at` datetime (required)

  Indexes: key [big_event_id, leg]; key [big_event_id, participant_id]; key [group_id, leg].
- Table `big_event_checkin_grants` (service-only):
  - `big_event_id`[36] (required)
  - `user_id`[36] (required)
  - `email`[320] (required)
  - `name`[120]
  - `bus_ids` string[36] array
  - `expires_at` datetime
  - `granted_by`[36] (required)
  - `revoked_at` datetime
  - `invited_at` datetime

  Indexes: key [big_event_id]; key [user_id].
- `BIG_EVENT_TABLES.checkins`, `.checkinGrants`; `CHECKIN_ACTIONS`, `CHECKIN_METHODS`; `BigEventCheckinRow`, `BigEventCheckinGrantRow`.

- [ ] **Step 1:** Extend the schema test → FAIL. **Step 2:** Config + types. **Step 3:** shared tests + check-types PASS. **Step 4: Commit** `feat(big-events): schema for bus check-in`.

---

### Task 2: Shared check-in core

**Files:** Create `packages/shared/big-events/checkin/{access,state,scan,bus-list,tick,board}.ts`. They are server-only where they read Appwrite. Add tests with an in-memory fake db, as in `view/load.test.ts`.

**Produces:**
```ts
export interface CheckinAccess { bigEventId: string; slug: string; name: string; busIds: string[] | "all"; expiresAt: string }
export async function checkinAccessFor(input: { db; userId: string; now: Date }): Promise<CheckinAccess[]>; // K2: active grants (not revoked, not expired, event published and not past end+1d) + buses where contact_user_id = userId; merged per event
export function maySeeBus(access: CheckinAccess[], bigEventId: string, busId: string): boolean;
export function stateOf(rows: Pick<BigEventCheckinRow, "action"|"at"|"$id">[]): { checkedIn: boolean; at: string | null; method: "scan"|"manual" | null }; // latest row wins; ties by $id
export type ScanResult = "ok"|"already"|"wrong_bus"|"not_on_list"|"no_bus"|"invalid_pass"|"expired_pass";
export interface ScanAnswer { result: ScanResult; name?: string; busName?: string; at?: string; onBoard: number; total: number }
export async function scanForBus(input: { db; secret: string; now: Date; event: BigEventRow; busId: string; leg: "out"|"home"; code: string; byUserId: string }): Promise<ScanAnswer>; // K4
export async function busList(input: { db; event: BigEventRow; busId: string; leg: "out"|"home"; locale: "no"|"en" }): Promise<BusList>; // K5
export async function tick(input: { db; now: Date; event: BigEventRow; busId: string; leg; participantId: string; byUserId: string; undo: boolean }): Promise<{ person: BusListPerson; onBoard: number; total: number } | { error: "not_on_bus" }>;
export async function checkinBoard(input: { db; event: BigEventRow; busIds: string[] | "all" }): Promise<{ buses: { id; name; campusId; legs: Record<"out"|"home", { onBoard: number; total: number; missing: { participantId; name; phone }[] }> }[] }>;
```
Rules: a seat counts only on a bus of the participant's own campus (null equals null, as `varsFor`). A tick for someone not seated on that bus and leg gives `not_on_bus`.

- [ ] **Step 1: Failing tests:**
  - `access follows grants, bus limits, expiry and bus contacts`
  - `a scan on the right bus checks in and counts`
  - `a second scan on the same leg is already on board`
  - `wrong bus names the right one`
  - `not on the list and no bus`
  - `stale and expired passes say so`
  - `undo then scan counts once`
  - `the home list flags people who rode out`
  - `the board counts every bus and leg`
  - `another campus's bus seat doesn't count`
- [ ] **Step 2–4:** Run each failing test, implement, then run again until it passes.
- [ ] **Step 5: Commit** `feat(big-events): check-in core`.

---

### Task 3: api endpoints for the scanner

**Files:**
- Create `apps/api/src/app/api/big-events/checkin/route.ts`, `checkin/[slug]/buses/[busId]/route.ts`, `checkin/[slug]/scan/route.ts`, `checkin/[slug]/tick/route.ts`, plus a test for each.
- Reuse `resolveBigEventsCaller` (`apps/api/src/lib/big-events-request.ts`), and the member-pass scan rate limiter and the `MEMBER_PASS_SECRET` reader used by `apps/api/src/app/api/member-pass/scan/route.ts`.
- Add rows to `apps/docs/content/docs/developers/change-it/the-mobile-app.mdx`.

**Produces:** K6.

- [ ] **Step 1: Failing tests:**
  - `requires a token`
  - `lists only the buses I may scan`
  - `refuses a bus the caller can't scan`
  - `scan returns the answer and counts`
  - `tick and undo`
  - `rate limits scans`
  - `bad bodies are 400`
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit** `feat(big-events): check-in api for the scanner`.

---

### Task 4: Admin check-in actions

**Files:**
- Create `apps/admin/src/app/(portal)/_actions/big-event-checkin.ts` (actions only), `apps/admin/src/lib/big-events/checkin/*.ts` and their tests.
- Add access helpers to `apps/admin/src/lib/big-events/access.ts` if needed.

**Produces:** K7. Every action returns `{ ok: true, … } | { ok: false, error }`.
- `listCheckinGrants(bigEventId)` → grants + automatic bus contacts
- `inviteCheckinHelper(bigEventId, { email, name, busIds, expiresAt? })`
  - Copy `inviteScanner`'s find-or-create and SMTP invite.
  - New email copy in both languages: "Du kan sjekke inn folk på bussene til {event} i BISO-appen: Skanner → Innsjekk på buss." / "You can check people in on the buses for {event} in the BISO app: Scanner → Bus check-in."
- `resendCheckinInvite(grantId)`
- `revokeCheckinGrant(grantId)`
- `getCheckinBoard(bigEventId)`
- `tickFromAdmin(bigEventId, { busId, leg, participantId, undo })`

All of them audit with ids only.

- [ ] **Step 1: Failing tests:**
  - `campus admins only see their campus's buses`
  - `inviting reuses an existing account and sends the email`
  - `a grant can't name a bus the caller can't manage`
  - `revoke stops access`
  - `admin tick is logged with the admin as helper`
- [ ] **Step 2–4:** Run each failing test, implement, then run again until it passes. Then run check-types and the admin build.
- [ ] **Step 5: Commit** `feat(big-events): check-in actions`.

---

### Task 5: Admin Innsjekk tab

**Files:**
- Create `apps/admin/src/app/(portal)/big-events/[id]/checkin/page.tsx` + `_components/*` and their tests.
- Add the tab `{ key: "checkin", segment: "checkin" }` after Messages.
- Add copy under `adminPortal.bigEvents.checkin`.

**Produces:**
- **"Hvem kan sjekke inn" / "Who can check in":**
  - Add someone: email, name, buses (all, or chosen buses), and an end date with a default.
  - Grants list with Resend and Revoke.
  - Bus contacts listed with the label "Busskontakt (automatisk)" / "Bus contact (automatic)".
- **"Live-oversikt" / "Live board":**
  - A leg switch: "Ut" / "Out", "Hjem" / "Home".
  - A card per bus: "47/50", the missing names with their phones, and a tick button.
  - Ticked people are listed with Undo.
  - It polls every 15 s while the tab is visible.
- Read-only for people without the rights.

- [ ] **Step 1: Failing component tests:**
  - `shows counts and missing names per bus`
  - `ticks and undoes`
  - `adds a helper limited to one bus`
  - `the tab sits after Messages`
- [ ] **Step 2–4:** Run each failing test, implement, then run again until it passes. Then run check-types and the admin build.
- [ ] **Step 5: Commit** `feat(big-events): check-in tab`.

---

### Task 6: Retention

**Files:** `apps/api/src/app/api/cron/cleanup-big-events/route.ts` (+ test). Update the scheduled-jobs and big-events retention lines in the docs.

**Produces:** K8. Use the existing `deleteForEvent` pattern and budget.

- [ ] **Step 1: Failing test:** `deletes check-ins and check-in grants 30 days after the end`. **Step 2–4.** **Step 5: Commit** `feat(big-events): forget check-ins after the event`.

---

### Task 7: Retire the old Groups feature

**Files:**
- Delete:
  - `apps/admin/src/app/(portal)/events/[id]/segments/**`, except `rsvp-panel.tsx` (+ test), which moves.
  - `_actions/event-segments.ts`. `listEventRsvps` and `EventRsvpEntry` move to `_actions/event-rsvps.ts`.
  - `segmentSchema` / `SegmentFormValues` in `_actions/schemas.ts`.
  - `communications/_components/composer/group-picker.tsx`.
- Modify:
  - The composer who-step (remove the "A group from an event" card), `composer-state.ts` (`initialValuesForGroup`), `use-audience-reach.ts`, `communications/[id]/page.tsx` (`?group=`).
  - `_actions/composer.ts`: remove `canReachGroup`, `listEventsWithGroups`, `listGroupsForEvent`, `getGroupById` and the segment reach branch.
  - `events/_components/event-studio-dashboard.tsx`: the Logistics link becomes "RSVP-er" / "RSVPs" → `/events/[id]/rsvps`.
- Create `apps/admin/src/app/(portal)/events/[id]/rsvps/page.tsx`.
- Update the tests that referenced segments (the list is in the ledger's pre-flight).

**Keep:**
- `lib/announcements/{audience-label,audience-policy,segment-scope}.ts`.
- `announcements.ts` segment name lookups and `push-dispatch.ts` segment dispatch. They serve existing rows and scheduled sends. Put a comment on each: "existing segment announcements only; no new ones are created (big events stage 6)".
- `tickster-sync.ts` unchanged.

- [ ] **Step 1:** Write the RSVPs page test (`shows the RSVPs on their own page`) and a composer test (`no group-from-an-event audience`). Both FAIL.
- [ ] **Step 2:** Remove and move the files.
- [ ] **Step 3:** Run admin `bun test src` (only the known content-translation failure may remain), check-types, and the admin build. Grep shows no imports of the deleted modules.
- [ ] **Step 4: Commit** `refactor(events): retire event groups, keep rsvps`.

---

### Task 8: Docs and verification

**Files:**
- Create `apps/docs/content/docs/guide/big-events/check-in.mdx` (+ `meta.json`).
- Update:
  - `guide/big-events/index.mdx` (the "Innsjekk for andre grupper" line stays as a later item).
  - `guide/members-and-benefits/scan-member-passes.mdx`: a short pointer that bus check-in is separate.
  - `guide/events/run-the-event.mdx` and `guide/events/index.mdx`: the groups steps are removed, and RSVPs are on their own page.
  - `guide/announcements/send-an-announcement.mdx` and `announcements/index.mdx`: the "group from an event" audience is gone.
  - The screenshots manifest entry for `/segments`, which becomes `/rsvps`.
  - `developers/.../data-model.mdx`: the old tables are noted as retired and awaiting removal.

Describe only what works today. The app's scanner mode ships in app release 2 (Stage 6b), so say "in the BISO app (from the January update)". Use Norwegian labels first, with the English in brackets, verbatim.

- [ ] **Step 1:** Write the pages, then run `cd apps/docs && bun test`.
- [ ] **Step 2:** Full verification:
  - check-types
  - shared, admin (known failure only), api, web, docs and editor tests
  - builds for admin, api, web and docs
  - ultracite on the changed files
- [ ] **Step 3: Commit** `docs(big-events): bus check-in guide; event groups retired`.

---

## Owner steps after Stage 6a

- Push the two new tables, then regenerate the types.
- Confirm that `event_segments`, `segment_members` and `event_attendees` hold nothing worth keeping, then schedule a cleanup PR that drops them along with the remaining read and dispatch code.
- Deploy api and admin.
- Stage 6b: the app's scanner mode, in BISO-Flutter, against K6. Target: in the stores by **15 January 2027**.
