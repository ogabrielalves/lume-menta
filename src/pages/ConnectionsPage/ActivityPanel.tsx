import { BeveledPanel } from "@/components/molecules/BeveledPanel";
import { Icon } from "@/components/particles/Icon";
import type { IconName } from "@/components/particles/Icon";
import type { ActivityEvent, ActivityKind } from "@/utils/activity";
import { formatEventTime } from "@/utils/activity";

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

function describe(event: ActivityEvent): { text: string; subject: string } {
  if (event.kind === "connect") return { text: "Conectou em", subject: event.subject };
  if (event.kind === "apply") {
    const label = event.rows === 1 ? "alteração" : "alterações";

    return { text: `Aplicou ${event.rows} ${label} em`, subject: event.subject };
  }

  return { text: "Executou consulta em", subject: event.subject };
}

export function ActivityPanel({ events, now }: ActivityPanelProps) {
  const hasEvents = events.length > 0;

  return (
    <BeveledPanel>
      <div className="px-[17px] pt-[15px] pb-[9px]">
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-[7px] text-3xs font-semibold tracking-caps text-fg-soft uppercase">
            <span className="size-1 rounded-[1px] bg-accent-strong" />
            Atividade
          </span>
        </div>
        {hasEvents ? (
          <ul className="mt-[7px] flex flex-col">
            {events.map((event) => {
              const { text, subject } = describe(event);

              return (
                <li
                  key={event.id}
                  className="flex items-start gap-[11px] border-b border-line py-[9px]"
                >
                  <span className="w-10 shrink-0 pt-0.5 font-mono text-[11px] text-dim">
                    {formatEventTime(event.at, now)}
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
          <p className="py-3 text-[12.5px] text-muted">
            Suas conexões, consultas e alterações aparecem aqui.
          </p>
        )}
      </div>
    </BeveledPanel>
  );
}
