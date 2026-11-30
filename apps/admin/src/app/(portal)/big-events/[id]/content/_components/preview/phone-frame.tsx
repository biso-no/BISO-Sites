import type { ParticipantView } from "@repo/shared/big-events/view/types";
import { BigEventScreen } from "@repo/ui/components/big-event-screen/big-event-screen";
import type { BigEventScreenCopy } from "@repo/ui/components/big-event-screen/copy";
import type { ScreenLocale } from "@repo/ui/components/big-event-screen/format";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { STUDIO } from "../../../../../_components/studio";

/** Why there is no screen to show. */
export type FrameProblem = "failed" | "invalid" | "no_access" | "not_found";

interface PhoneFrameProps {
  copy: BigEventScreenCopy;
  loading: boolean;
  locale: ScreenLocale;
  /** Nobody to preview: no people on the list and no buses. */
  nobody: boolean;
  problem: FrameProblem | null;
  view: ParticipantView | null;
}

function FrameNote({ children }: { children: string }) {
  return (
    <p className="px-2 py-10 text-center text-ink-muted text-sm">{children}</p>
  );
}

/**
 * A phone-sized frame (about 390 px) showing the participant screen as the
 * web shows it. `biso-surface-v2` gives it the students' brand colours,
 * since the admin's own theme is different.
 */
export function PhoneFrame({
  copy,
  loading,
  locale,
  nobody,
  problem,
  view,
}: PhoneFrameProps) {
  const t = useTranslations("adminPortal.bigEvents.content.preview");
  let body: ReactNode;
  if (nobody) {
    body = <FrameNote>{t("nobody")}</FrameNote>;
  } else if (problem) {
    body = <FrameNote>{t(`refusals.${problem}`)}</FrameNote>;
  } else if (view) {
    body = (
      <div
        className={`transition-opacity ${loading ? "opacity-60" : "opacity-100"}`}
      >
        <BigEventScreen copy={copy} locale={locale} view={view} />
      </div>
    );
  } else {
    body = <FrameNote>{t("loading")}</FrameNote>;
  }

  return (
    <div
      className="mx-auto w-full max-w-[390px] rounded-[2.75rem] border-[10px] shadow-lg"
      style={{ background: STUDIO.ink, borderColor: STUDIO.ink }}
    >
      <section
        aria-busy={loading}
        aria-label={t("frame")}
        className="biso-surface biso-surface-v2 h-[640px] overflow-y-auto rounded-[2.1rem] bg-surface px-3 pt-8 pb-10 font-sans text-ink xl:h-[min(680px,calc(100vh-24rem))] xl:min-h-[420px]"
        lang={locale === "no" ? "nb" : "en"}
      >
        {body}
      </section>
    </div>
  );
}
