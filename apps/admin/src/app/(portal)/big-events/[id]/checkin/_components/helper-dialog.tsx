"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/ui/components/ui/dialog";
import { useTranslations } from "next-intl";
import { type FormEvent, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { GrantableBus } from "@/lib/big-events/checkin/grants";
import type { CheckinInviteAnswer } from "@/lib/big-events/checkin/results";
import { inviteCheckinHelper } from "../../../../_actions/big-event-checkin";
import { PortalButton } from "../../../../_components/portal-button";
import {
  PortalField,
  PortalInput,
} from "../../../../_components/portal-fields";
import { SERIF_STACK, STUDIO } from "../../../../_components/studio";
import {
  type EndFields,
  endFieldsFrom,
  expiresAtFrom,
  grantBusesText,
  isEmail,
  refusalKey,
} from "./checkin-text";
import { BusChoice, EndField } from "./helper-fields";

/** A bus contact without access (ruling R9): their name, their bus only. */
export interface HelperPrefill {
  busId: string;
  name: string;
}

interface HelperDialogProps {
  bigEventId: string;
  /** The buses the caller may name (ruling R10). */
  buses: GrantableBus[];
  canGrantAllBuses: boolean;
  /** The big event's end + 1 day, which the end fields start on. */
  defaultExpiresAt: string;
  onClose: () => void;
  /** After the invite was saved: the list is loaded again. */
  onSaved: () => void;
  prefill: HelperPrefill | null;
}

type FormErrors = Partial<Record<"buses" | "email" | "ends", string>>;

function firstChoice(
  props: Pick<HelperDialogProps, "buses" | "canGrantAllBuses" | "prefill">
): string[] {
  if (props.prefill) {
    return [props.prefill.busId];
  }
  // A campus admin with a single bus has nothing to choose.
  const [only] = props.buses;
  return !props.canGrantAllBuses && only && props.buses.length === 1
    ? [only.id]
    : [];
}

/**
 * "Add someone who can check in": email, name, all buses or chosen ones,
 * and when the access ends (Oslo time). Sending is disabled while the
 * invite is on its way, so a double click can't make two grants.
 */
export function HelperDialog(props: HelperDialogProps) {
  const { bigEventId, buses, canGrantAllBuses, defaultExpiresAt } = props;
  const t = useTranslations("adminPortal.bigEvents.checkin");
  const tc = useTranslations("adminPortal.common");
  const [email, setEmail] = useState("");
  const [name, setName] = useState(props.prefill?.name ?? "");
  // Nothing chosen at first, "All buses" neither (ruling R14).
  const [allBuses, setAllBuses] = useState(false);
  const [chosen, setChosen] = useState(() => firstChoice(props));
  const [end, setEnd] = useState<EndFields>(() =>
    endFieldsFrom(defaultExpiresAt)
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);

  const toggle = (busId: string) => {
    setAllBuses(false);
    setChosen((prev) =>
      prev.includes(busId)
        ? prev.filter((id) => id !== busId)
        : [...prev, busId]
    );
  };

  /** What was saved. Re-inviting adds (ruling R13): say what they have now. */
  function announce({ emailed, grant, merged }: CheckinInviteAnswer) {
    if (merged) {
      toast.success(
        t("form.merged", {
          buses: grantBusesText(grant, {
            allBuses: t("helpers.allBuses"),
            otherCampus: (count) => t("helpers.otherCampusBuses", { count }),
          }),
          name: grant.name ?? grant.email,
        })
      );
    }
    if (!emailed) {
      toast.warning(t("helpers.notEmailed"));
    } else if (!merged) {
      toast.success(t("form.sent", { email: grant.email }));
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) {
      return;
    }
    const expiresAt = expiresAtFrom(end, defaultExpiresAt, new Date());
    const problems: FormErrors = {};
    if (!isEmail(email)) {
      problems.email = t("form.errors.email");
    }
    if (!allBuses && chosen.length === 0) {
      problems.buses = t("form.errors.buses");
    }
    if (expiresAt === undefined) {
      problems.ends = t("form.errors.ends");
    }
    setErrors(problems);
    if (expiresAt === undefined || Object.keys(problems).length > 0) {
      return;
    }
    sending.current = true;
    startTransition(async () => {
      try {
        const result = await inviteCheckinHelper(bigEventId, {
          busIds: allBuses
            ? []
            : buses.filter((bus) => chosen.includes(bus.id)).map((b) => b.id),
          email: email.trim(),
          expiresAt,
          name: name.trim() || null,
        });
        if (!result.ok) {
          toast.error(t(`refusals.${refusalKey("invite", result.error)}`));
          return;
        }
        announce(result);
        props.onSaved();
        props.onClose();
      } catch {
        toast.error(t("refusals.failed"));
      } finally {
        sending.current = false;
      }
    });
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!(open || pending)) {
          props.onClose();
        }
      }}
      open
    >
      <DialogContent
        className="max-h-[90vh] overflow-y-auto border-[#e5dcca] bg-[#fffdf8] sm:max-w-lg sm:rounded-2xl"
        style={{ color: STUDIO.ink }}
      >
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={handleSubmit}
        >
          <DialogHeader>
            <DialogTitle
              className="break-words font-normal text-[26px] leading-tight"
              style={{ fontFamily: SERIF_STACK }}
            >
              {t("form.title")}
            </DialogTitle>
            <DialogDescription style={{ color: STUDIO.ink3 }}>
              {t("form.description")}
            </DialogDescription>
          </DialogHeader>
          <PortalField error={errors.email} label={t("form.email")} required>
            <PortalInput
              aria-label={t("form.email")}
              autoComplete="off"
              error={Boolean(errors.email)}
              maxLength={320}
              onChange={(event) => setEmail(event.target.value)}
              type="email"
              value={email}
            />
          </PortalField>
          <PortalField label={t("form.name")}>
            <PortalInput
              aria-label={t("form.name")}
              autoComplete="off"
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              type="text"
              value={name}
            />
          </PortalField>
          <BusChoice
            allBuses={allBuses}
            buses={buses}
            canGrantAllBuses={canGrantAllBuses}
            chosen={chosen}
            error={errors.buses}
            onAll={() => {
              setAllBuses(true);
              setChosen([]);
            }}
            onToggle={toggle}
          />
          <EndField end={end} error={errors.ends} onChange={setEnd} />
          <DialogFooter className="gap-2">
            <PortalButton
              disabled={pending}
              onClick={props.onClose}
              variant="ghost"
            >
              {tc("cancel")}
            </PortalButton>
            <PortalButton loading={pending} type="submit" variant="primary">
              {t("form.send")}
            </PortalButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
