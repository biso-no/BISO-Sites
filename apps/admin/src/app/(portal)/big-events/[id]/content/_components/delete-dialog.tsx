import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/ui/components/ui/alert-dialog";
import { useTranslations } from "next-intl";
import { PortalButton } from "../../../../_components/portal-button";
import { SERIF_STACK, STUDIO } from "../../../../_components/studio";

interface DeleteContentDialogProps {
  /** What the item is called; null while closed. */
  name: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  pending: boolean;
}

/** "Delete …?": asks before an item leaves the participants' screen. */
export function DeleteContentDialog({
  name,
  onCancel,
  onConfirm,
  pending,
}: DeleteContentDialogProps) {
  const t = useTranslations("adminPortal.bigEvents.content.deleteDialog");
  const tc = useTranslations("adminPortal.common");
  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (!(open || pending)) {
          onCancel();
        }
      }}
      open={name !== null}
    >
      <AlertDialogContent
        className="border-[#e5dcca] bg-[#fffdf8] sm:rounded-2xl"
        style={{ color: STUDIO.ink }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle
            className="break-words font-normal text-[26px] leading-tight"
            style={{ fontFamily: SERIF_STACK }}
          >
            {t("title", { name: name ?? "" })}
          </AlertDialogTitle>
          <AlertDialogDescription
            className="text-sm leading-6"
            style={{ color: STUDIO.ink2 }}
          >
            {t("description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel disabled={pending}>
            {tc("cancel")}
          </AlertDialogCancel>
          <PortalButton loading={pending} onClick={onConfirm} variant="danger">
            {t("confirm")}
          </PortalButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
