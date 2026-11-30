import type { ProgrammeItemView } from "@repo/shared/big-events/view/programme";
import type { ParticipantView } from "@repo/shared/big-events/view/types";
import { cn } from "@repo/ui/lib/utils";
import { osloDay, osloDayHeading, osloTime, telHref } from "./format";
import {
  Card,
  meta,
  OutLink,
  pillLink,
  type ScreenContext,
  textLink,
  type Update,
  UpdateItem,
} from "./parts";

/**
 * The screen's longer sections: the whole programme, the updates list, the
 * info pages, contacts and links. Each renders nothing when it has nothing.
 */

function byDay(items: ProgrammeItemView[]): ProgrammeItemView[][] {
  const days = new Map<string, ProgrammeItemView[]>();
  for (const item of items) {
    const day = osloDay(item.startsAt);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return [...days.values()];
}

function timeSpan(item: ProgrammeItemView): string {
  const start = osloTime(item.startsAt);
  return item.endsAt ? `${start}–${osloTime(item.endsAt)}` : start;
}

export function ProgrammeSection({
  ctx,
  items,
}: {
  ctx: ScreenContext;
  items: ProgrammeItemView[];
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <Card label={ctx.copy.programme}>
      <div className="space-y-4">
        {byDay(items).map((day) => (
          <div key={day[0]?.id}>
            <h4 className="type-body-sm font-bold">
              {day[0] ? osloDayHeading(day[0].startsAt, ctx.locale) : null}
            </h4>
            <ol className="mt-1 divide-y divide-edge">
              {day.map((item) => (
                <li className="type-body-sm flex gap-3 py-2" key={item.id}>
                  <time
                    className="type-data w-24 flex-none"
                    dateTime={item.startsAt}
                  >
                    {timeSpan(item)}
                  </time>
                  <div className="min-w-0">
                    <p className="font-semibold">{item.title}</p>
                    {item.place ? <p className={meta}>{item.place}</p> : null}
                    {item.note ? (
                      <p className={cn(meta, "whitespace-pre-line")}>
                        {item.note}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function UpdatesSection({
  ctx,
  title,
  updates,
}: {
  ctx: ScreenContext;
  title: string;
  updates: Update[];
}) {
  if (updates.length === 0) {
    return null;
  }
  return (
    <Card label={title}>
      <ul className="divide-y divide-edge">
        {updates.map((update) => (
          <li className="py-3 first:pt-0 last:pb-0" key={update.id}>
            {update.important ? (
              <p className="type-label text-danger">{ctx.copy.important}</p>
            ) : null}
            <UpdateItem ctx={ctx} update={update} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Rich text from the organizers' info pages, in the screen's type roles. */
const RICH_TEXT = cn(
  "type-body-sm mt-2 space-y-3 break-words text-ink",
  "[&_h3]:type-heading-card [&_h3]:mt-4",
  "[&_li]:mt-1 [&_ol]:list-decimal [&_ol]:ps-5 [&_ul]:list-disc [&_ul]:ps-5",
  "[&_a]:text-ink-accent [&_a]:underline [&_a]:underline-offset-4",
  "[&_strong]:font-bold",
  "[&_audio]:w-full [&_img]:h-auto [&_img]:max-w-full [&_video]:max-w-full",
  "[&_figcaption]:type-body-sm [&_figcaption]:mt-1 [&_figcaption]:text-ink-muted"
);

/** Info pages fold open one at a time, so the phone screen stays short. */
export function InfoSection({
  ctx,
  pages,
}: {
  ctx: ScreenContext;
  pages: ParticipantView["info"];
}) {
  if (pages.length === 0) {
    return null;
  }
  return (
    <Card label={ctx.copy.info}>
      <div className="divide-y divide-edge">
        {pages.map((page) => (
          <details className="py-2 first:pt-0 last:pb-0" key={page.id}>
            <summary className="type-body cursor-pointer rounded-biso-sm font-bold focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2">
              {page.title}
            </summary>
            <div
              className={RICH_TEXT}
              // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized with sanitizeInfoHtml on save and again on read (Stage 4 C3).
              dangerouslySetInnerHTML={{ __html: page.html }}
            />
          </details>
        ))}
      </div>
    </Card>
  );
}

/** Organizer contacts, emergency ones first, tap to call or write. */
export function ContactsSection({
  contacts,
  ctx,
}: {
  contacts: ParticipantView["contacts"];
  ctx: ScreenContext;
}) {
  if (contacts.length === 0) {
    return null;
  }
  const ordered = [
    ...contacts.filter((c) => c.emergency),
    ...contacts.filter((c) => !c.emergency),
  ];
  return (
    <Card label={ctx.copy.contacts}>
      <ul className="divide-y divide-edge">
        {ordered.map((contact) => (
          <li className="py-3 first:pt-0 last:pb-0" key={contact.id}>
            <p className="type-body flex flex-wrap items-center gap-x-2 font-bold">
              {contact.name || contact.role}
              {contact.emergency ? (
                <span className="type-label rounded-biso-pill bg-danger/10 px-2 py-0.5 text-danger">
                  {ctx.copy.emergency}
                </span>
              ) : null}
            </p>
            {contact.name && contact.role ? (
              <p className={meta}>{contact.role}</p>
            ) : null}
            <p className="type-body-sm mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {contact.phone ? (
                <a className={textLink} href={telHref(contact.phone)}>
                  {contact.phone}
                </a>
              ) : null}
              {contact.email ? (
                <a className={textLink} href={`mailto:${contact.email}`}>
                  {contact.email}
                </a>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function LinksSection({
  ctx,
  links,
}: {
  ctx: ScreenContext;
  links: ParticipantView["links"];
}) {
  if (links.length === 0) {
    return null;
  }
  return (
    <Card label={ctx.copy.links}>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.id}>
            <OutLink
              className={pillLink}
              href={link.url}
              newTab={ctx.copy.newTab}
            >
              {link.label}
            </OutLink>
          </li>
        ))}
      </ul>
    </Card>
  );
}
