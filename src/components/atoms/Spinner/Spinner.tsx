import { useTranslation } from "@/hooks/useTranslation";
import { cx } from "@/utils/classNames";

export type SpinnerSize = "md" | "lg";

export type SpinnerProps = {
  size?: SpinnerSize;
};

const SIZE_CLASSES: Record<SpinnerSize, string> = {
  md: "size-4",
  lg: "size-5",
};

export function Spinner({ size = "md" }: SpinnerProps) {
  const { t } = useTranslation();
  return (
    <svg
      role="status"
      aria-label={t("common.loading")}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      className={cx("keep-motion shrink-0 animate-spin", SIZE_CLASSES[size])}
    >
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}
