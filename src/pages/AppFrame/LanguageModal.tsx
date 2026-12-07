import { Button } from "@/components/atoms/Button";
import { Modal } from "@/components/organisms/Modal";
import { Icon } from "@/components/particles/Icon";
import { useTranslation } from "@/hooks/useTranslation";
import { LOCALES } from "@/locales";
import type { Locale } from "@/locales";
import { useLocaleStore } from "@/stores/localeStore";
import { cx } from "@/utils/classNames";

type LanguageModalProps = {
  onClose: () => void;
};

export function LanguageModal({ onClose }: LanguageModalProps) {
  const { locale, t } = useTranslation();
  const setLocale = useLocaleStore((state) => state.setLocale);

  function handleSelect(selected: Locale) {
    setLocale(selected);
    onClose();
  }

  return (
    <Modal
      title={t("language.title")}
      onClose={onClose}
      actions={<Button onClick={onClose}>{t("common.close")}</Button>}
    >
      <div role="radiogroup" aria-label={t("language.title")} className="flex flex-col gap-2">
        {LOCALES.map((item) => {
          const isSelected = item.id === locale;

          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => handleSelect(item.id)}
              className={cx(
                "flex items-center gap-3 rounded-[10px] border px-4 py-3 text-left hover:bg-hover",
                isSelected ? "border-accent-strong bg-accent-soft" : "border-line-strong bg-field",
              )}
            >
              <span className={isSelected ? "text-accent-strong" : "text-dim"}>
                <Icon name="globe" />
              </span>
              <span className="flex flex-1 flex-col">
                <span className="text-sm font-semibold text-fg">{item.label}</span>
                <span className="text-xs text-muted">{item.region}</span>
              </span>
              {isSelected && (
                <span className="text-accent-strong">
                  <Icon name="check" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
