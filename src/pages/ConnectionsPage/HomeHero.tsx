import { Button } from "@/components/atoms/Button";
import { Icon } from "@/components/particles/Icon";
import { Logo } from "@/components/particles/Logo";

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
  const savedText = `${savedCount} ${savedCount === 1 ? "conexão salva" : "conexões salvas"}.`;

  return (
    <div className="relative flex h-[212px] shrink-0 items-center gap-7 overflow-hidden rounded-[20px] border border-line bg-panel px-[30px]">
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(760px 360px at 14% -10%, color-mix(in srgb, var(--color-accent) 16%, transparent), transparent 62%), radial-gradient(620px 320px at 92% 6%, color-mix(in srgb, var(--color-sky) 8%, transparent), transparent 60%)",
        }}
      />
      <span className="absolute -top-10 -right-[26px] opacity-[0.09]">
        <Logo size={290} />
      </span>

      <div className="relative flex min-w-0 flex-1 flex-col gap-3">
        <span className="flex items-center gap-[7px] text-3xs font-semibold tracking-caps text-accent-strong uppercase">
          <span className="size-1 rounded-[1px] bg-accent-strong" />
          Espaço de trabalho · Lume
        </span>
        <h1 className="text-5xl leading-[1.02] font-bold tracking-tighter">{greeting}</h1>
        <p className="max-w-[560px] text-[14.5px] leading-normal text-muted">
          {hasConnections ? savedText : "Crie sua primeira conexão para começar."}
          {hasLastConnection && (
            <>
              {" "}
              A última foi aberta {lastConnectionTimeAgo} em{" "}
              <span className="font-mono text-fg-soft">{lastConnectionName}</span>.
            </>
          )}
        </p>
      </div>

      <div className="relative flex flex-col items-stretch gap-2.5">
        <Button variant="primary" size="lg" onClick={onNewConnection}>
          <Icon name="plus" strokeWidth={2} />
          Nova conexão
        </Button>
        <Button size="lg" disabled={!canOpenQuery} onClick={onOpenQuery}>
          <Icon name="code" />
          Abrir consulta
        </Button>
      </div>
    </div>
  );
}
