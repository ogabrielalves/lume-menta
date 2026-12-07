import { useMemo } from "react";
import { useLocaleStore } from "@/stores/localeStore";
import { createTranslator } from "@/utils/translate";

export function useTranslation() {
  const locale = useLocaleStore((state) => state.locale);
  const t = useMemo(() => createTranslator(locale), [locale]);

  return { locale, t };
}
