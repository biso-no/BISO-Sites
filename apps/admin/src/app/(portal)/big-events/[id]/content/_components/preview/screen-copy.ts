import {
  type BigEventScreenCopy,
  type ScreenTranslate,
  screenCopyFrom,
} from "@repo/ui/components/big-event-screen/copy";
import type { ScreenLocale } from "@repo/ui/components/big-event-screen/format";
import { IntlMessageFormat } from "intl-messageformat";
import type { AbstractIntlMessages } from "next-intl";

/** `bigEvents.screen` in both languages: the preview switches between them. */
export type ScreenMessages = Record<ScreenLocale, AbstractIntlMessages>;

/**
 * A `t` over one language's `bigEvents.screen`, formatted with the ICU
 * formatter next-intl itself uses. The admin's own `useTranslations` only
 * knows the admin's language; the preview shows either.
 */
function screenTranslator(
  locale: ScreenLocale,
  messages: AbstractIntlMessages
): ScreenTranslate {
  const formats = new Map<string, IntlMessageFormat>();
  return (key, values) => {
    let node: AbstractIntlMessages | string | undefined = messages;
    for (const part of key.split(".")) {
      node = typeof node === "string" ? undefined : node?.[part];
    }
    if (typeof node !== "string") {
      // next-intl's own fallback for a missing message.
      return `bigEvents.screen.${key}`;
    }
    let format = formats.get(key);
    if (!format) {
      format = new IntlMessageFormat(node, locale === "no" ? "nb" : "en");
      formats.set(key, format);
    }
    return String(format.format(values));
  };
}

/**
 * The screen's words in `locale`, from the same `bigEvents.screen`
 * messages the web uses (ruling R3), whatever language the admin is in.
 */
export function screenCopy(
  locale: ScreenLocale,
  messages: ScreenMessages
): BigEventScreenCopy {
  return screenCopyFrom(screenTranslator(locale, messages[locale]));
}
