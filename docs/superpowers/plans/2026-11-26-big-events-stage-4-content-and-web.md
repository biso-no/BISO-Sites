# Big events — Stage 4 (Event page content + web page) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Organizers fill a big event's participant screen: programme, a checklist, info pages, contacts and links. They see it in a phone-sized preview, as any participant or as "someone on Bus 2", at any moment from before the trip to after it. Signed-in students read their own trip at `biso.no/big-events/<slug>`: their buses, room, programme with Now/Next, updates, info, contacts and links. The app gets the same view from two api endpoints in Stage 5.

**Architecture:**
- One new service-only table, `big_event_content`, has a `kind` column and paired `_no`/`_en` text columns.
- A pure view model lives in `packages/shared/big-events/view/`: phases, programme Now/Next and the `ParticipantView` type. A server-only loader, `loadParticipantView`/`loadMyView`, builds one participant's view with the admin client and never carries other people's contact details.
- The web page, the api endpoints and the admin preview all use that loader.
- The web page and the admin preview render one shared presentational component in `packages/ui`.

**Tech Stack:** Next.js 16 (web, admin, api), Appwrite TablesDB via `@repo/api`, vitest (shared, api, web), bun:test (admin), next-intl, `translateContentFields` + `scheduleContentTranslation` (after()), `sanitize-html` via `@repo/editor/sanitize`.

**Spec:** `docs/superpowers/specs/2026-11-24-big-events-design.md`. D8 and D12 bind this stage; D2, D11 (the api contract the app will read) and D13 apply too. The mockup is `docs/superpowers/specs/2026-11-24-big-events/event-screen.html`. The Stage 1–3 handovers in `.superpowers/` hold the rulings and carry-overs.

**Stacked on Stage 3** (`feat/big-events-messages`, PR #132). Base commit `4d4c0f86`.

## Decisions this plan makes (binding; record as rulings)

- **C1 One content table.** `big_event_content` (service-only) has `kind` ∈ [programme, checklist, info, contact, link]. Text is stored in paired `_no`/`_en` columns, like every big-event table. Fields per kind:
  - programme: `starts_at`, optional `ends_at`, `title`, `place`, `note`;
  - checklist: `title` (the item text);
  - info: `title`, `body` (HTML);
  - contact: `name`, `title` (the role), `phone`, `email`, `emergency`;
  - link: `title` (the label), `url`.

  Programme sorts by `starts_at`; the other kinds sort by `sort`. Content is per big event, not per campus (YAGNI; a later stage can add `campus_ids`).
- **C2 Translation "as for events".** The organizer writes in the admin's language. On save, when the other language's fields are empty, or were filled by the machine earlier (`auto_lang` names that language), `scheduleContentTranslation` (after()) fills them with `translateContentFields` (`contentType: "big_event_content"`) and sets `auto_lang`. It first re-reads the row and skips the write when the source changed meanwhile. Editing the machine-filled language by hand clears `auto_lang`, so it is never overwritten again. Names, phones, emails and URLs are never translated. Only organizer text reaches the AI.
- **C3 Info HTML** comes from `DescriptionBlockEditor`. It is sanitized on save and on read with one allowlist, `sanitizeInfoHtml` (new export of `@repo/editor/sanitize`):
  - tags `p, h3, ul, ol, li, strong, em, br, a, figure, figcaption, img, video, audio`;
  - `a[href]` limited to http(s), mailto and tel;
  - `img/video/audio[src]` limited to https;
  - no attributes beyond those, plus `alt`, `controls` and `title`.
- **C4 Phases** (Oslo time, D8):
  - `before` lasts until `starts_at`;
  - `during` runs from `starts_at` to `ends_at`, with "Day N of M" counted in Oslo calendar days;
  - `going_home` covers the Oslo calendar day of **my** home bus's `home_departs_at`, from that day's start until the day ends, and wins over during and after;
  - `after` lasts until `ends_at` + 7 days;
  - `hidden` comes after that.

  Draft and archived big events are `not_found` to students.
- **C5 What a participant sees about others (D8):**
  - the names (first + last) of roommates and buddy-group members;
  - team names only, with no member names;
  - the bus contact's name and phone;
  - organizer contacts.

  Never any other participant's email, phone or ticket data. Buses show only when `bus_lists_published_at` is set and Travel is on, and only buses of the participant's own campus (Stage 2 R19/R23).
- **C6 Updates** are the messages sent to me (`big_event_message_recipients` for my participant, message `status: "sent"`). They are rendered with my stored vars in my language (`renderText`, not `forPush`, so the first name stays: D6). Newest first, at most 50. Pinned Important ones come first during the event.
- **C7 Checklist automatic items** are on by default, with switches on the big event:
  - "Ticket connected to the app" / "Billett koblet til appen" is done when `user_id` is set;
  - "Membership valid" / "Gyldig medlemskap" is done when `membership_valid === true`.

  The web shows the checklist read-only (D12: no ticking).
- **C8 api endpoints for the app** (JWT, like `api/membership`):
  - `GET /api/big-events` returns my visible big events (slug, name, phase, dates) for the Stage 5 Home card;
  - `GET /api/big-events/[slug]` returns my `ParticipantView`, or `404 {error:"not_found"}` / `403 {error:"not_participant"}`.

  Locale is `?locale=no|en`, else the user row's `locale` (`"no"` gives Norwegian, otherwise English).
- **C9 Web page** at `apps/web/src/app/(public)/big-events/[slug]/page.tsx`:
  - signed out: a sign-in state with `redirectTo` back;
  - signed in without BI: `NeedsBiSignInState`;
  - not on the list: "You're not on the list for this event" plus a "Connect your ticket" link to `/connect/help`;
  - `hidden`: "This trip is over";
  - otherwise the screen.

  The page carries `robots: noindex`.
- **C10 "Open in the app"** shows only when the new feature flag `big_events_app_screen` is on (off until app release 1 is in the stores) and the browser is a phone. The link is `https://<web>/app/big-events/<slug>`. A web route `/app/big-events/[slug]` redirects to `/big-events/[slug]`, so a desktop browser never 404s. The connected state of the connect page links to the trip page ("See your trip" / "Se turen din"), and R32's "Open in the app" stays hidden.
- **C11 Emails link to the web page (D11/D12).** Message emails gain a button in each language section, "Se turen din" / "See your trip", pointing to `${webBase}/big-events/<slug>`.
- **C12 Access:**
  - Anyone with big-event access sees the Content tab and the preview.
  - Only `canEditBigEventSettings` edits content (R16 helpers; add one if needed).
  - The preview's "Preview as" lists only participants and buses the caller may see (D2).
  - Audit records ids and counts only.

## Global Constraints

- Everything in the Stage 1–3 Global Constraints still applies:
  - Bun; data access through `@repo/api`; service-only tables.
  - `"use server"` files export only async functions. After touching one, run `bun run build --filter=admin` (or `--filter=web`).
  - Audit with ids and counts only; no IDs or jargon in admin or student copy.
  - All strings in BOTH `en` and `no`.
  - Never push, deploy, push the schema or write production data.
  - Commit trailer: two lines, per the contract.
- Access decisions only through the `apps/admin/src/lib/big-events/access.ts` helpers (R16).
- No participant personal data goes to AI. Translation receives only organizer-written content text.
- Nobody rides, or is shown, another campus's bus (Stage 2 R19/R23).
- The web follows `apps/web/CLAUDE.md`: no anonymous session on page view, `createAdminClient` only in server code, and new actions return `{ success, data?, error? }`.
- New tables and columns go in `packages/api/appwrite.config.json` + `packages/shared/big-events/schema.test.ts`; the owner pushes them. New build-time env vars go in `turbo.json` (none planned).
- Brand: "Dare to be more." stays English; no literal-translated idioms or self-praise in copy.

## Review Focus

1. **A participant with a stale seat on another campus's bus, or a bus before the lists are published.** The view shows no such bus. → Task 3 `shows only published buses of my own campus`.
2. **Phase boundaries in Oslo time.** Cover 23:30 UTC (already the next day in Oslo), the home-bus day, and exactly `ends_at + 7 days`. → Task 2 `phases follow Oslo calendar days`.
3. **Other participants' contact details.** Roommates and buddies are names only, teams have no members, and no participant email or phone appears anywhere in the JSON. → Task 3 `the view never carries other participants' contact details`.
4. **Info page HTML with a script, an `onerror`, a `javascript:` link or an http image.** All of it is removed both on save and on read. → Task 3 `info html is sanitized`; Task 7 `saving info html sanitizes it`.
5. **A signed-in student who isn't on the list, a draft event, and an event that ended more than 7 days ago.** Each gets a friendly state, never another person's data or a crash. → Task 5 `states: signed out, not on the list, over, not found`; Task 4 `not on the list answers 403`.

---

### Task 1: Schema, types and the app-screen switch

**Files:** `packages/api/appwrite.config.json`, `packages/shared/big-events/{tables,types,schema.test}.ts`, `packages/shared/utils/feature-flags.ts`.

**Produces:**
- Table `big_event_content` (service-only, `$permissions: []`, `rowSecurity: false`) with these columns:
  - `big_event_id`[36] required;
  - `kind` enum [programme, checklist, info, contact, link] required;
  - `sort` int default 0;
  - `title_no`, `title_en`[300];
  - `body_no`, `body_en` mediumtext (copy the announcements body column shape);
  - `place_no`, `place_en`[200]; `note_no`, `note_en`[500];
  - `starts_at`, `ends_at` datetime;
  - `name`[200], `phone`[40], `email`[320], `url`[1000];
  - `emergency` bool default false;
  - `auto_lang` enum [no, en];
  - `updated_by`[36].

  Index: key [big_event_id, kind].
- `big_events` gains `checklist_ticket` and `checklist_membership` (bool, default true).
- `BIG_EVENT_TABLES.content = "big_event_content"`, `CONTENT_KINDS` + `ContentKind`, and `BigEventContentRow`. The new fields are added to `BigEventRow`.
- Feature flag: `{ key: "big_events_app_screen", group: "big_events", title: "Big events: open in the app", description: "Show \"Open in the app\" on the web trip page. Turn on when the app version with the trip screen is in the stores.", defaultEnabled: false }`.

- [ ] **Step 1:** Extend `EXPECTED_COLUMNS` and the enum tests; they FAIL.
- [ ] **Step 2:** Add the config, types and flag.
- [ ] **Step 3:** shared tests + root check-types PASS.
- [ ] **Step 4: Commit** `feat(big-events): schema for event page content`.

---

### Task 2: View model — phases, programme, types (pure, shared)

**Files:** Create `packages/shared/big-events/view/{phase,programme,types}.ts` (+ tests, vitest). Reuse the Oslo date helpers the big-event code already uses (find them; don't add a second Oslo helper).

**Produces:**
```ts
export type Phase = "before" | "during" | "going_home" | "after" | "hidden";
export interface PhaseInfo { phase: Phase; day: number | null; days: number; daysToGo: number | null }
export function eventPhase(input: { startsAt: string; endsAt: string; homeDepartsAt: string | null; now: Date }): PhaseInfo; // C4; daysToGo = Oslo calendar days until the start date (0 = today); day/days 1-based Oslo days
export interface ProgrammeItemView { id: string; startsAt: string; endsAt: string | null; title: string; place: string | null; note: string | null }
export function programmeMoment(items: ProgrammeItemView[], now: Date): { now: ProgrammeItemView | null; next: ProgrammeItemView | null; today: ProgrammeItemView[] };
// now = latest started item still running (ends_at > now, or no ends_at and the next item hasn't started); next = first item starting after now; today = items on now's Oslo date, sorted
export interface BusView { name: string; departsAt: string | null; meetingPoint: string | null; mapsUrl: string | null; arrivalNote: string | null; contactName: string | null; contactPhone: string | null }
export interface ParticipantView {
  event: { slug: string; name: string; placeName: string | null; placeAddress: string | null; startsAt: string; endsAt: string; heroImageUrl: string | null };
  phase: PhaseInfo;
  me: { firstName: string; connected: boolean; membershipValid: boolean | null };
  buses: { out: BusView | null; home: BusView | null; published: boolean };
  room: { name: string; number: string | null; roommates: string[] } | null;
  groups: { kind: "buddy" | "team" | "other"; name: string; members: string[] }[]; // members only for buddy (C5)
  programme: ProgrammeItemView[]; moment: ReturnType<typeof programmeMoment>;
  checklist: { id: string; text: string; auto: "ticket" | "membership" | null; done: boolean | null }[];
  info: { id: string; title: string; html: string }[];
  contacts: { id: string; name: string; role: string | null; phone: string | null; email: string | null; emergency: boolean }[];
  links: { id: string; label: string; url: string }[];
  updates: { id: string; title: string; body: string; important: boolean; pinned: boolean; sentAt: string; automatic: boolean }[];
}
export function pickText(no: string | null, en: string | null, locale: "no" | "en"): string; // own language, else the other, else ""
```
- [ ] **Step 1: Failing tests:**
  - `phases follow Oslo calendar days`: 23:30 UTC the evening before is already the next Oslo day; "Day 2 of 4"; the home-bus day is `going_home`; `ends_at + 7 days` is the last `after` moment, and one minute later it is `hidden`.
  - `now and next follow the clock`
  - `today lists only today's items in order`
  - `text falls back to the other language`
- [ ] **Step 2–4:** RED, then implement, then GREEN.
- [ ] **Step 5: Commit** `feat(big-events): participant view model`.

---

### Task 3: View loader (server-only, shared) + info HTML sanitizer

**Files:**
- Create `packages/shared/big-events/view/load.ts` (`import "server-only"`) (+ test with an in-memory fake db, as in `messages/*.test.ts`).
- Add `sanitizeInfoHtml` to `packages/editor/src/editor/sanitize-doc.ts`, exported from `@repo/editor/sanitize` (+ test).

**Produces:**
```ts
export function sanitizeInfoHtml(html: string): string; // C3 allowlist
export async function loadParticipantView(input: { db: TablesDB; event: BigEventRow; participant: BigEventParticipantRow | PreviewParticipant; locale: "no" | "en"; now: Date }): Promise<ParticipantView>;
export type PreviewParticipant = { kind: "bus"; busId: string; campusId: string | null }; // admin "someone on Bus 2": no name, no room, that bus both ways (its home leg if set)
export type MyViewResult = { status: "ok"; view: ParticipantView } | { status: "not_found" } | { status: "not_participant"; eventName: string } | { status: "over"; eventName: string };
export async function loadMyView(input: { db: TablesDB; slug: string; userId: string; locale: "no" | "en"; now: Date }): Promise<MyViewResult>; // published only; participant by index [big_event_id, user_id]
export async function listMyBigEvents(input: { db: TablesDB; userId: string; locale: "no" | "en"; now: Date }): Promise<{ slug: string; name: string; phase: Phase; startsAt: string; endsAt: string; daysToGo: number | null }[]>; // published, not hidden
```
Rules: C4–C7. Updates use `parseStoredVars` + `renderText` from `messages/`. Info bodies go through `sanitizeInfoHtml` on read.
- [ ] **Step 1: Failing tests:**
  - `shows only published buses of my own campus`
  - `room shows roommates' names, buddies show names, teams show no members`
  - `the view never carries other participants' contact details` (serialize the view and assert that no other participant's email or phone appears)
  - `updates are mine, sent, newest first, in my language with my details`
  - `checklist automatic items follow the switches and my data`
  - `info html is sanitized`
  - `a draft event is not found; a non-participant gets not_participant; over 7 days after the end is over`
  - `someone on Bus 2 sees that bus and no room`
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit** `feat(big-events): participant view loader`.

---

### Task 4: api endpoints for the app

**Files:** Create `apps/api/src/app/api/big-events/route.ts` and `apps/api/src/app/api/big-events/[slug]/route.ts` (+ tests). Follow `api/membership/route.ts`: Bearer required, `createAuthenticatedClient`, `createAdminClient`, `Cache-Control: private, no-store`, CORS + `OPTIONS`, `dynamic = "force-dynamic"`.

**Produces:** C8. Responses are `{ events: […] }` and `{ view: ParticipantView }`. Errors are `401 {error:"unauthorized"}`, `404 {error:"not_found"}` (also used for "over"), and `403 {error:"not_participant"}`.
- [ ] **Step 1: Failing tests:**
  - `requires a token`
  - `lists my visible big events`
  - `returns my view in the asked language`
  - `not on the list answers 403`
  - `a draft or unknown slug answers 404`
- [ ] **Step 2–4.** Also add the two endpoints to the developer docs page that lists api routes for the app (find it under `apps/docs/content/docs/developers/`).
- [ ] **Step 5: Commit** `feat(big-events): api my-view endpoints`.

---

### Task 5: Shared screen component + web trip page

**Files:**
- Create `packages/ui/components/big-event-screen/*.tsx`: presentational, no data fetching, no next-intl import. Props are `{ view: ParticipantView; copy: BigEventScreenCopy; locale: "no"|"en"; appLink?: string | null }`.
- Create `apps/web/src/app/(public)/big-events/[slug]/page.tsx` (+ states) and `apps/web/src/app/(public)/app/big-events/[slug]/page.tsx` (redirect).
- Create `apps/web/src/lib/big-events/trip.ts` (server: session → `loadMyView`).
- Add copy in `packages/i18n/messages/{en,no}/bigEvents.json` under `screen.*` and `trip.*`.
- Modify the connect page's connected state (C10).

**Produces:**
- `BigEventScreen` follows the mockup's structure per phase (D8):
  - **before:** hero with countdown; out bus card when published; room; latest update; checklist read-only; sections for programme, info, contacts and links.
  - **during:** Important updates first; Now/Next; today's programme; room; sections.
  - **going_home:** home bus first; today's programme; updates.
  - **after:** thanks plus links.
- Bus card details: departure time (Oslo), meeting point, map link, arrival note, and the bus contact as a `tel:` link.
- Updates show text with its line breaks kept. Info HTML is rendered from the already-sanitized `html`.
- `BigEventScreenCopy` is a plain object type exported from the component. Each app builds it from `bigEvents.screen.*`.
- Web page states per C9. "Open in the app" follows C10 (flag + phone user agent).

- [ ] **Step 1: Failing tests (web vitest):**
  - `states: signed out, not on the list, over, not found`
  - `renders my bus, room and programme for each phase`
  - `open in the app only with the switch on a phone`
  - `the app link path redirects to the trip page`
- [ ] **Step 2–4:** run web check-types and `bun run build --filter=web`.
- [ ] **Step 5: Commit** `feat(big-events): web trip page`.

---

### Task 6: Message emails link to the trip page

**Files:** Modify `packages/shared/big-events/messages/email.ts` (+ test) and its caller in `delivery-queue.ts` (pass `webBase` and the slug).

**Produces:** C11. Each language section gets `button: { label: "Se turen din" | "See your trip", url: `${webBase}/big-events/${encodeURIComponent(slug)}` }`.
- [ ] **Step 1: Failing test:** `message emails link to the trip page in each language`.
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit** `feat(big-events): message emails link to the trip page`.

---

### Task 7: Admin content actions

**Files:**
- Create `apps/admin/src/app/(portal)/_actions/big-event-content.ts` (actions only) + `apps/admin/src/lib/big-events/content/*.ts` (validation, translation snapshot, ordering; pure where possible) (+ tests).
- Modify `_actions/big-events.ts` so `updateBigEvent` accepts `checklist_ticket` and `checklist_membership`.

**Produces:**
- `listContent(bigEventId): Promise<{ ok: true; items: ContentItem[]; canEdit: boolean } | { ok: false; error: "no_access" }>`
- `saveContent(bigEventId, input: ContentInput & { id?: string; lang: "no"|"en" }): Promise<{ ok: true; id: string } | { ok: false; error: "no_access" | "invalid" | "not_found" }>`
- `deleteContent(id)`
- `moveContent(id, direction: "up" | "down")` (not for programme)

Rules:
- `ContentInput` is a zod discriminated union per kind, with C1 fields and lengths matching the columns. `url` must be http(s). `email` must be valid. Programme `ends_at` must be after `starts_at`.
- C2 translation: snapshot, then `after()`, then re-read and skip if the source changed, then write the other language plus `auto_lang`. A save in the `auto_lang` language clears it.
- C3 sanitize on save. C12 access. Audit `big_event.content.save|delete|move` with ids only.

- [ ] **Step 1: Failing tests:**
  - `campus admins without settings access can read but not save`
  - `saving info html sanitizes it`
  - `the other language is filled in the background only when empty or machine-filled`
  - `a hand edit of the machine language stops later overwrites`
  - `a source changed during translation isn't overwritten`
  - `programme end before start is refused`
  - `move swaps neighbours`
- [ ] **Step 2–4:** admin tests, check-types, `bun run build --filter=admin`.
- [ ] **Step 5: Commit** `feat(big-events): content actions`.

---

### Task 8: Admin Content tab

**Files:**
- Create `apps/admin/src/app/(portal)/big-events/[id]/content/page.tsx` + `_components/*` (+ tests).
- Add tab `{ key: "content", segment: "content" }` after Groups.
- Add copy under `adminPortal.bigEvents.content`.

**Produces:**
- One section per kind ("Programme / Program", "Before you go / Før du drar", "Practical info / Praktisk info", "Contacts / Kontakter", "Links / Lenker"), each with a list, Add, Edit (dialog) and Delete (confirm). Up/down buttons for every kind except programme. "Updates" is a short note linking to the Messages tab (D8: no separate editor).
- Dialog fields per C1 in the admin's language. An "Other language" disclosure shows the other language's fields, editable, with an "Automatically translated" badge when `auto_lang` names it.
- Info uses `DescriptionBlockEditor`. Programme uses Oslo date and time inputs. The two checklist automatic-item switches sit in the checklist section.
- Read-only for callers without edit rights.

- [ ] **Step 1: Failing component tests:**
  - `adds a programme item with Oslo time`
  - `shows the automatic translation badge`
  - `read-only without settings access`
  - `the tab sits after Groups`
- [ ] **Step 2–4:** check-types and admin build.
- [ ] **Step 5: Commit** `feat(big-events): content tab`.

---

### Task 9: Admin preview

**Files:**
- Create `apps/admin/src/app/(portal)/big-events/[id]/content/_components/preview/*` (+ tests).
- Add the action `previewParticipantView(bigEventId, as: { participantId: string } | { busId: string }, at: string /* ISO */, locale: "no"|"en")` in `_actions/big-event-content.ts`.

**Produces:**
- A phone-sized frame, about 390 px wide, rendering `BigEventScreen` (Task 5) beside the editor.
- "Preview as / Forhåndsvis som": a search over participants the caller may see, plus "Someone on <bus>" for each visible bus.
- Date/time slider from `starts_at` − 14 days to `ends_at` + 7 days. Presets: "Before / Før", "During / Under", "Going home / Hjemreise", "After / Etter".
- The preview refreshes after each content save.
- The action refuses `no_access` for a participant or bus the caller can't see (D2).

- [ ] **Step 1: Failing tests:**
  - `preview as someone on a bus`
  - `campus admins can't preview another campus's participant`
  - `slider presets move the phase`
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit** `feat(big-events): content preview`.

---

### Task 10: Staff guide and verification

**Files:**
- `apps/docs/content/docs/guide/big-events/content.mdx` (+ `meta.json`).
- Updates to `messages.mdx` (emails link to the trip page), `import-and-connect.mdx` (the connected page links to the trip page) and `index.mdx`.
- A developer page for the trip page + endpoints (Task 4 may have started it).

Describe only what works today; the app screen comes in Stage 5. Norwegian label first, English in brackets, verbatim from the UI.

- [ ] **Step 1:** Write; run `cd apps/docs && bun test`.
- [ ] **Step 2:** Full verification: check-types; shared; admin (known content-translation failure only); api; web; docs; scheduled-dispatch; builds of admin, api, web and docs; ultracite on changed files.
- [ ] **Step 3: Commit** `docs(big-events): event page content guide`.

---

## Owner steps after Stage 4

- Push `big_event_content` and the two `big_events` columns, then regenerate types.
- Deploy api, admin and web.
- Turn on `big_events_app_screen` once app release 1 (Stage 5) is in the stores.
- Hand-check: fill the Content tab for Winter Games, preview it as someone on a bus across the slider, then open `biso.no/big-events/<slug>` signed in with a test BI account that is on the list.
