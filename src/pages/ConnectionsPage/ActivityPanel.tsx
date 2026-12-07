import { GlassPanel } from "@/components/molecules/GlassPanel";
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
    <GlassPanel>
      <div className="px-[22px] pt-5 pb-2">
        <h2 className="font-mono text-2xs font-medium tracking-caps text-dim uppercase">
          {t("activity.title")}
        </h2>
        {hasEvents ? (
          <ul className="mt-2 flex flex-col">
            {events.map((event) => {
              const { text, subject } = describe(event, t);

              return (
                <li
                  key={event.id}
                  className="flex items-start gap-3 border-b border-line py-3 last:border-b-0"
                >
                  <span className="w-11 shrink-0 pt-0.5 font-mono text-xs text-dim">
                    {formatEventTime(event.at, now, t)}
                  </span>
                  <span className="flex pt-0.5 text-dim">
                    <Icon name={ACTIVITY_ICONS[event.kind]} size="sm" />
                  </span>
                  <span className="min-w-0 flex-1 text-[13.5px] leading-[1.45] text-fg">
                    {text} <span className="font-mono text-[12.5px]">{subject}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-3 text-[13px] text-muted">{t("activity.empty")}</p>
        )}
      </div>
    </GlassPanel>
  );
}
