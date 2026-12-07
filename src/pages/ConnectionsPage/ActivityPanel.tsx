import { BeveledPanel } from "@/components/molecules/BeveledPanel";
import { Icon } from "@/components/particles/Icon";
import type { IconName } from "@/components/particles/Icon";
import type { ActivityEvent, ActivityKind } from "@/utils/activity";
import { formatEventTime } from "@/utils/activity";
import type { Translate } from "@/utils/translate";
import { useTranslation } from "@/hooks/useTranslation";

type ActivityPanelProps = {
  events: ActivityEvent[];
  now: number;
};

const ACTIVITY_ICONS: Record<ActivityKind, IconName> = {
  connect: "connection",
  query: "code",
  apply: "pencil",
  read: "table",
};

function describe(event: ActivityEvent, t: Translate): { text: string; subject: string } {
  if (event.kind === "connect") return { text: t("activity.connected"), subject: event.subject };
  if (event.kind === "apply") {
    const isSingleChange = event.rows === 1;
    const text = isSingleChange
      ? t("activity.appliedOne", { count: event.rows })
      : t("activity.appliedOther", { count: event.rows });

    return { text, subject: event.subject };
  }

  return { text: t("activity.ranQuery"), subject: event.subject };
}

export function ActivityPanel({ events, now }: ActivityPanelProps) {
  const { t } = useTranslation();
  const hasEvents = events.length > 0;

  return (
    <BeveledPanel>
      <div className="px-[17px] pt-[15px] pb-[9px]">
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-[7px] text-3xs font-semibold tracking-caps text-fg-soft uppercase">
            <span className="size-1 rounded-[1px] bg-accent-strong" />
            {t("activity.title")}
          </span>
        </div>
        {hasEvents ? (
          <ul className="mt-[7px] flex flex-col">
            {events.map((event) => {
              const { text, subject } = describe(event, t);

              return (
                <li
                  key={event.id}
                  className="flex items-start gap-[11px] border-b border-line py-[9px]"
                >
                  <span className="w-10 shrink-0 pt-0.5 font-mono text-[11px] text-dim">
                    {formatEventTime(event.at, now, t)}
                  </span>
                  <span className="flex pt-px text-accent-strong">
                    <Icon name={ACTIVITY_ICONS[event.kind]} size="sm" />
                  </span>
                  <span className="min-w-0 flex-1 text-[12.5px] leading-[1.45] text-fg-soft">
                    {text} <span className="font-mono text-[11.5px] text-fg">{subject}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-3 text-[12.5px] text-muted">{t("activity.empty")}</p>
        )}
      </div>
    </BeveledPanel>
  );
}
