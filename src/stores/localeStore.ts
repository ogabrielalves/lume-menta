import { create } from "zustand";
import { DEFAULT_LOCALE, isLocale } from "@/locales";
import type { Locale } from "@/locales";

const STORAGE_KEY = "lume-menta-locale";

function readStoredLocale(): Locale {
  const stored = localStorage.getItem(STORAGE_KEY);

  return isLocale(stored) ? stored : DEFAULT_LOCALE;
}

type LocaleState = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
};

export const useLocaleStore = create<LocaleState>()((set) => ({
  locale: readStoredLocale(),

  setLocale: (locale) => {
    localStorage.setItem(STORAGE_KEY, locale);
    document.documentElement.lang = locale;
    set({ locale });
  },
}));
