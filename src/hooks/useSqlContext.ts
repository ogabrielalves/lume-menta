import { useSessionStore } from "@/stores/sessionStore";
import { DEFAULT_ENGINE } from "@/utils/engines";
import { getDefaultSchema } from "@/utils/sql";

export function useSqlContext() {
  const connection = useSessionStore((state) => state.session?.connection);
  const selectedDatabase = useSessionStore((state) => state.selectedDatabase);
  const engine = connection?.engine ?? DEFAULT_ENGINE;
  const database = connection?.database || selectedDatabase;
  const schema = getDefaultSchema(engine, database);

  return { engine, schema, database };
}
