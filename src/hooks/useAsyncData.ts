import { useCallback, useEffect, useState } from "react";
import { getErrorMessage } from "@/services/tauri";

type AsyncState<T> = {
  data: T | null;
  error: string | null;
  isLoading: boolean;
};

export function useAsyncData<T>(load: () => Promise<T>) {
  const [state, setState] = useState<AsyncState<T>>({ data: null, error: null, isLoading: true });
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isStale = false;

    setState((previous) => ({ ...previous, error: null, isLoading: true }));

    load()
      .then((data) => {
        if (!isStale) setState({ data, error: null, isLoading: false });
      })
      .catch((error: unknown) => {
        if (!isStale) setState({ data: null, error: getErrorMessage(error), isLoading: false });
      });

    return () => {
      isStale = true;
    };
  }, [load, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);

  return { ...state, reload };
}
