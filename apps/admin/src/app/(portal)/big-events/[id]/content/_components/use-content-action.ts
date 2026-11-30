import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { refusalKey } from "./content-text";

type ActionResult = { ok: true } | { error: unknown; ok: false };

interface RunOptions {
  /** Called when the action refused or failed, e.g. to undo a switch. */
  onFail?: () => void;
  onSuccess?: () => void;
  /** The toast after it worked; none for a move. */
  success?: string;
}

/**
 * Runs a Content tab action: a refusal becomes a plain sentence, anything
 * else that goes wrong "Couldn't save", and the list is fetched again after
 * every change (or when the item turned out to be gone).
 */
export function useContentAction() {
  const t = useTranslations("adminPortal.bigEvents.content.refusals");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<ActionResult>, options: RunOptions = {}) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          const key = refusalKey(result.error);
          toast.error(t(key));
          options.onFail?.();
          if (key === "not_found") {
            router.refresh();
          }
          return;
        }
        if (options.success) {
          toast.success(options.success);
        }
        options.onSuccess?.();
        router.refresh();
      } catch {
        toast.error(t("failed"));
        options.onFail?.();
      }
    });
  }

  return { pending, run };
}
