import type { CheckinGrantStatus } from "@repo/shared/big-events/checkin/grant-status";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { CheckinGrantView } from "@/lib/big-events/checkin/grants";
import { PortalButton } from "../../../../_components/portal-button";
import { STUDIO } from "../../../../_components/studio";
import { osloWhen } from "./checkin-text";

const STATUS_COLOR: Record<CheckinGrantStatus, string> = {
  active: STUDIO.leaf,
  expired: STUDIO.ink3,
  revoked: STUDIO.claret,
};

/** A small outlined label, as the Messages history's status. */
export function OutlineBadge({
  children,
  color,
}: {
  children: ReactNode;
  color: string;
}) {
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 font-medium text-[11px] uppercase tracking-[0.05em]"
      style={{ border: `0.5px solid ${color}`, color }}
    >
      {children}
    </span>
  );
}

/** The bordered row every helper and bus contact sits in. */
export const ROW_CLASS = "flex flex-col gap-1.5 rounded-xl px-4 py-3";
export const ROW_STYLE = {
  background: "rgba(255,255,255,0.55)",
  border: `0.5px solid ${STUDIO.rule}`,
} as const;

interface GrantRowProps {
  grant: CheckinGrantView;
  onResend: (grant: CheckinGrantView) => void;
  onRevoke: (grant: CheckinGrantView) => void;
  /** Another change is being saved. */
  pending: boolean;
}

/**
 * One helper: who, which buses, until when and the status. Resend and
 * Revoke only on an active grant the caller may manage.
 */
export function GrantRow({
  grant,
  onResend,
  onRevoke,
  pending,
}: GrantRowProps) {
  const t = useTranslations("adminPortal.bigEvents.checkin.helpers");
  const locale = useLocale();
  const label = grant.name ?? grant.email;
  const active = grant.status === "active";
  const endedAt =
    grant.status === "revoked"
      ? (grant.revokedAt ?? grant.expiresAt)
      : grant.expiresAt;
  const buses = grant.allBuses
    ? t("allBuses")
    : [
        ...grant.buses.map((bus) => bus.name),
        grant.otherCampusBuses > 0
          ? t("otherCampusBuses", { count: grant.otherCampusBuses })
          : null,
      ]
        .filter(Boolean)
        .join(", ");
  const when = osloWhen(endedAt, locale);

  return (
    <li className={ROW_CLASS} style={ROW_STYLE}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p
            className="break-words font-medium text-[15px]"
            style={{ color: STUDIO.ink }}
          >
            {label}
          </p>
          {grant.name && (
            <p className="break-all text-xs" style={{ color: STUDIO.ink3 }}>
              {grant.email}
            </p>
          )}
        </div>
        <OutlineBadge color={STATUS_COLOR[grant.status]}>
          {t(`status.${grant.status}`)}
        </OutlineBadge>
      </div>
      <p className="text-sm" style={{ color: STUDIO.ink2 }}>
        {buses}
      </p>
      <p className="text-xs" style={{ color: STUDIO.ink3 }}>
        {active ? t("ends", { when }) : t("ended", { when })}
        {active && grant.invitedAt
          ? ` · ${t("inviteSent", { when: osloWhen(grant.invitedAt, locale) })}`
          : null}
      </p>
      {active && !grant.invitedAt && grant.canManage && (
        <p className="text-xs" style={{ color: STUDIO.claret }}>
          {t("inviteNotSent")}
        </p>
      )}
      {active && grant.canManage && (
        <div className="flex flex-wrap gap-2 pt-1">
          <PortalButton
            aria-label={t("resendLabel", { name: label })}
            disabled={pending}
            onClick={() => onResend(grant)}
            size="sm"
          >
            {t("resend")}
          </PortalButton>
          <PortalButton
            aria-label={t("revokeLabel", { name: label })}
            disabled={pending}
            onClick={() => onRevoke(grant)}
            size="sm"
            variant="ghost"
          >
            {t("revoke")}
          </PortalButton>
        </div>
      )}
    </li>
  );
}
