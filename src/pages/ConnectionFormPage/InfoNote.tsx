import { Icon } from "@/components/particles/Icon";
import type { IconName } from "@/components/particles/Icon";

type InfoNoteProps = {
  icon: IconName;
  text: string;
};

export function InfoNote({ icon, text }: InfoNoteProps) {
  return (
    <p className="flex items-start gap-3 rounded-[20px] border border-line bg-panel px-[18px] py-4 text-[13px] leading-normal text-muted">
      <span className="flex pt-px text-accent-strong">
        <Icon name={icon} />
      </span>
      {text}
    </p>
  );
}
