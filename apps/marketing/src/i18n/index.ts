import { en, type Messages } from "./en";
import type { Locale } from "./locales";

const MESSAGES: Record<Locale, Messages> = {
  en,
};

export const messagesFor = (locale: Locale): Messages => MESSAGES[locale];
