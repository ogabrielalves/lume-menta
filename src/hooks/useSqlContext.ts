import { useSessionStore } from "@/stores/sessionStore";
import { DEFAULT_ENGINE } from "@/utils/engines";
import { getDefaultSchema } from "@/utils/sql";

export function useSqlContext() {
  const connection = useSessionStore((state) => state.session?.connection);
  const engine = connection?.engine ?? DEFAULT_ENGINE;
  const schema = getDefaultSchema(engine, connection?.database ?? "");

  return { engine, schema };
}
