import { Button } from "@/components/atoms/Button";
import { Icon } from "@/components/particles/Icon";
import { useTranslation } from "@/hooks/useTranslation";

type HomeHeroProps = {
  greeting: string;
  savedCount: number;
  lastConnectionName: string | null;
  lastConnectionTimeAgo: string | null;
  canOpenQuery: boolean;
  onNewConnection: () => void;
  onOpenQuery: () => void;
};

export function HomeHero({
  greeting,
  savedCount,
  lastConnectionName,
  lastConnectionTimeAgo,
  canOpenQuery,
  onNewConnection,
  onOpenQuery,
}: HomeHeroProps) {
  const hasConnections = savedCount > 0;
  const hasLastConnection = lastConnectionName !== null && lastConnectionTimeAgo !== null;
  const { t } = useTranslation();
  const isSingleSaved = savedCount === 1;
  const savedText = isSingleSaved
    ? t("hero.savedOne", { count: savedCount })
    : t("hero.savedOther", { count: savedCount });

  return (
    <div className="relative flex shrink-0 flex-wrap items-center justify-between gap-6 overflow-hidden rounded-[22px] border border-line bg-hero p-9 shadow-card">
      <div className="relative flex min-w-0 flex-1 flex-col">
        <span className="font-mono text-2xs font-medium tracking-caps text-dim uppercase">
          {t("hero.workspace")}
        </span>
        <h1 className="mt-3.5 mb-2.5 text-[56px] leading-none font-bold tracking-[-0.035em]">
          {greeting}
        </h1>
        <p className="max-w-[560px] text-[15px] leading-normal text-muted">
          {hasConnections ? savedText : t("hero.firstConnection")}
          {hasLastConnection && (
            <>
              {" "}
              {t("hero.lastOpened", { timeAgo: lastConnectionTimeAgo })}{" "}
              <span className="rounded-lg bg-chip px-2 py-0.5 font-mono text-[13.5px] font-medium text-fg">
                {lastConnectionName}
              </span>
              .
            </>
          )}
        </p>
      </div>

      <div className="relative flex w-[200px] flex-col items-stretch gap-2.5">
        <Button variant="primary" size="lg" onClick={onNewConnection}>
          <Icon name="plus" strokeWidth={2} />
          {t("connections.new")}
        </Button>
        <Button size="lg" disabled={!canOpenQuery} onClick={onOpenQuery}>
          <Icon name="code" />
          {t("hero.openQuery")}
        </Button>
      </div>
    </div>
  );
}
