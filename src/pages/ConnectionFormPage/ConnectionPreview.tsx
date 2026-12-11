import { Badge } from "@/components/atoms/Badge";
import { useTranslation } from "@/hooks/useTranslation";
import { getTagTone } from "@/utils/tags";

type ConnectionPreviewProps = {
  name: string;
  target: string;
  color: string;
  tags: string[];
};

export function ConnectionPreview({ name, target, color, tags }: ConnectionPreviewProps) {
  const { t } = useTranslation();
  const [firstTag] = tags;
  const title = name.trim() || t("connectionForm.name");

  return (
    <div className="flex flex-col gap-2">
      <span className="font-mono text-2xs font-medium tracking-[0.12em] text-dim uppercase">
        {t("connectionForm.preview")}
      </span>
      <div className="flex items-center gap-3.5 rounded-[20px] border border-line-strong bg-editor px-4 py-3.5">
        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold">{title}</span>
          <span className="truncate font-mono text-xs text-dim">{target}</span>
        </div>
        {firstTag && (
          <Badge variant={getTagTone(firstTag)} size="md" isUppercase>
            {firstTag}
          </Badge>
        )}
      </div>
    </div>
  );
}
