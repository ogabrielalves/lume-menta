import { useEffect, useState } from "react";
import { isWindowMaximized, onWindowResized } from "@/services/windowService";

export function useWindowMaximized(): boolean {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let isActive = true;
    let unlisten: (() => void) | null = null;

    async function refresh() {
      const nextIsMaximized = await isWindowMaximized().catch(() => false);

      if (isActive) setIsMaximized(nextIsMaximized);
    }

    void refresh();
    void onWindowResized(() => void refresh())
      .then((stop) => {
        if (isActive) unlisten = stop;
        else stop();
      })
      .catch(() => undefined);

    return () => {
      isActive = false;
      unlisten?.();
    };
  }, []);

  return isMaximized;
}
