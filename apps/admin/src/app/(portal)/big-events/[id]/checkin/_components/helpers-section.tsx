"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";
import type {
  CheckinGrantView,
  CheckinRefusal,
} from "@/lib/big-events/checkin/grants";
import type {
  CheckinEmailAnswer,
  CheckinGrantAnswer,
  CheckinGrantsList,
} from "@/lib/big-events/checkin/results";
import {
  listCheckinGrants,
  resendCheckinInvite,
  revokeCheckinGrant,
} from "../../../../_actions/big-event-checkin";
import { PortalButton } from "../../../../_components/portal-button";
import { SERIF_STACK, STUDIO } from "../../../../_components/studio";
import { BusContacts } from "./bus-contacts";
import { type CheckinActionKind, refusalKey } from "./checkin-text";
import { GrantRow } from "./grant-row";
import { HelperDialog, type HelperPrefill } from "./helper-dialog";
import { RevokeDialog } from "./revoke-dialog";

interface HelpersSectionProps {
  bigEventId: string;
  /** The grants, bus contacts and choices, as the page loaded them. */
  initial: CheckinGrantsList;
}

/** The open add form; `key` remounts it so it starts fresh. */
type DialogState = { key: number; prefill: HelperPrefill | null } | null;

type GrantResult =
  | CheckinGrantAnswer
  | CheckinEmailAnswer
  | CheckinRefusal<"ended" | "invalid" | "no_access" | "not_found">;

/**
 * "Who can check in" (plan K7): the helpers added by email with Resend and
 * Revoke, then the bus contacts. People who may not give access see it all
 * read-only.
 */
export function HelpersSection({ bigEventId, initial }: HelpersSectionProps) {
  const t = useTranslations("adminPortal.bigEvents.checkin");
  const [data, setData] = useState(initial);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [revoking, setRevoking] = useState<CheckinGrantView | null>(null);
  const [pending, startTransition] = useTransition();

  const reload = useCallback(async () => {
    try {
      const result = await listCheckinGrants(bigEventId);
      if (result.ok) {
        setData(result);
      }
    } catch {
      // The list stays as it was; the next change loads it again.
    }
  }, [bigEventId]);

  const open = (prefill: HelperPrefill | null) =>
    setDialog((prev) => ({ key: (prev?.key ?? 0) + 1, prefill }));

  function run(
    action: Exclude<CheckinActionKind, "invite" | "tick">,
    call: () => Promise<GrantResult>,
    success: string
  ) {
    startTransition(async () => {
      try {
        const result = await call();
        if (!result.ok) {
          toast.error(t(`refusals.${refusalKey(action, result.error)}`));
        } else if ("emailed" in result && !result.emailed) {
          toast.warning(t("helpers.notEmailed"));
        } else {
          toast.success(success);
        }
      } catch {
        toast.error(t("refusals.failed"));
      }
      setRevoking(null);
      await reload();
    });
  }

  return (
    <section aria-labelledby="checkin-helpers" className="flex flex-col gap-6">
      <div
        className="flex flex-wrap items-end justify-between gap-3 border-b pb-3"
        style={{ borderColor: STUDIO.rule }}
      >
        <div className="min-w-0">
          <h2
            className="text-3xl leading-none"
            id="checkin-helpers"
            style={{ color: STUDIO.ink, fontFamily: SERIF_STACK }}
          >
            {t("helpers.title")}
          </h2>
          <p className="mt-2 text-sm" style={{ color: STUDIO.ink3 }}>
            {t("helpers.help")}
          </p>
        </div>
        {data.canManage && (
          <PortalButton onClick={() => open(null)} size="sm">
            <Plus aria-hidden size={14} />
            {t("helpers.add")}
          </PortalButton>
        )}
      </div>

      {data.grants.length === 0 ? (
        <p className="text-sm" style={{ color: STUDIO.ink4 }}>
          {t("helpers.empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.grants.map((grant) => (
            <GrantRow
              grant={grant}
              key={grant.id}
              onResend={(row) =>
                run(
                  "resend",
                  () => resendCheckinInvite(row.id),
                  t("helpers.resent")
                )
              }
              onRevoke={setRevoking}
              pending={pending}
            />
          ))}
        </ul>
      )}

      <BusContacts
        contacts={data.contacts}
        onGive={
          data.canManage
            ? (bus) => open({ busId: bus.id, name: bus.contactName ?? "" })
            : undefined
        }
        waiting={data.buses.filter((bus) => bus.contactName)}
      />

      {dialog && (
        <HelperDialog
          bigEventId={bigEventId}
          buses={data.buses}
          canGrantAllBuses={data.canGrantAllBuses}
          defaultExpiresAt={data.defaultExpiresAt}
          key={dialog.key}
          onClose={() => setDialog(null)}
          onSaved={reload}
          prefill={dialog.prefill}
        />
      )}
      <RevokeDialog
        name={revoking ? (revoking.name ?? revoking.email) : null}
        onCancel={() => setRevoking(null)}
        onConfirm={() => {
          if (revoking) {
            run(
              "revoke",
              () => revokeCheckinGrant(revoking.id),
              t("helpers.revoked")
            );
          }
        }}
        pending={pending}
      />
    </section>
  );
}
