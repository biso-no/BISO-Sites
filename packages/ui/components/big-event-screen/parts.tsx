import type { ParticipantView } from "@repo/shared/big-events/view/types";
import { cn } from "@repo/ui/lib/utils";
import type { ReactNode } from "react";
import type { BigEventScreenCopy } from "./copy";
import { isWebUrl, osloDayAndTime, type ScreenLocale } from "./format";

/**
 * The screen's building blocks. Colours are the redesign's aliases
 * (`text-ink`, `bg-surface-raised`, `border-edge`…): apps/web resolves them
 * to the BISO palette, and where that surface isn't mounted (apps/admin
 * outside its page canvas) each falls back to the matching shadcn token
 * (`--foreground`, `--card`, `--border`…), so the screen reads in both.
 */
export interface ScreenContext {
  copy: BigEventScreenCopy;
  locale: ScreenLocale;
}

export type Update = ParticipantView["updates"][number];

export const meta = "type-body-sm text-ink-muted";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2";

export const textLink = cn(
  "break-words text-ink-accent underline underline-offset-4 hover:no-underline focus-visible:rounded-biso-sm",
  focusRing
);

export const pillLink = cn(
  "type-label inline-flex items-center gap-2 rounded-biso-pill border border-edge px-4 py-2 text-ink transition-colors hover:border-ink-accent hover:text-ink-accent",
  focusRing
);

export const primaryLink = cn(
  "type-label inline-flex w-full items-center justify-center gap-2 rounded-biso-pill bg-action px-5 py-3 text-action-ink transition-opacity hover:opacity-90",
  focusRing
);

/** A card with its label as the heading. */
export function Card({
  children,
  className,
  label,
  labelClassName,
}: {
  children: ReactNode;
  className?: string;
  label: string;
  labelClassName?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-biso-md border border-edge bg-surface-raised p-4 text-ink sm:p-5",
        className
      )}
    >
      <h3 className={cn("type-label text-ink-muted", labelClassName)}>
        {label}
      </h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/**
 * A link out of the screen. Web links open a new tab (the admin preview
 * stays put); `mailto:` and `tel:` open their app.
 */
export function OutLink({
  children,
  className,
  href,
  newTab,
}: {
  children: ReactNode;
  className: string;
  href: string;
  newTab: string;
}) {
  if (!isWebUrl(href)) {
    return (
      <a className={className} href={href}>
        {children}
      </a>
    );
  }
  return (
    <a
      className={className}
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      {children}
      <span className="sr-only"> {newTab}</span>
    </a>
  );
}

/**
 * One update: its title, its text with the line breaks kept (plain text,
 * never HTML) and when it was sent.
 */
export function UpdateItem({
  ctx,
  update,
}: {
  ctx: ScreenContext;
  update: Update;
}) {
  return (
    <div>
      {update.title ? (
        <p className="type-body font-bold text-ink">{update.title}</p>
      ) : null}
      {update.body ? (
        <p className="type-body-sm mt-1 whitespace-pre-line break-words text-ink">
          {update.body}
        </p>
      ) : null}
      <p className={cn(meta, "mt-1")}>
        <time dateTime={update.sentAt}>
          {osloDayAndTime(update.sentAt, ctx.locale)}
        </time>
      </p>
    </div>
  );
}
