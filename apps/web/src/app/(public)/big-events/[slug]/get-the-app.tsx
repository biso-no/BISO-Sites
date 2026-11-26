import { useTranslations } from "next-intl";
import { AppStoreBadge } from "@/components/layout/app-store-badge";

/**
 * "Get the BISO app" with both store buttons, under "Open in the app"
 * (ruling R26): that link does nothing on a phone without the app.
 */
export function GetTheApp() {
  const t = useTranslations("common.footer.app");
  return (
    <div className="flex flex-col gap-2">
      <p className="type-label text-ink">{t("heading")}</p>
      <div className="flex flex-wrap gap-2.5">
        <AppStoreBadge
          hint={t("appleHint")}
          platform="ios"
          storeName={t("appleStore")}
        />
        <AppStoreBadge
          hint={t("googleHint")}
          platform="android"
          storeName={t("googlePlay")}
        />
      </div>
    </div>
  );
}
