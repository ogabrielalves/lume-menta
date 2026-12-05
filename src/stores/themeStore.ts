import { create } from "zustand";

export type Theme = "dark" | "light";

const STORAGE_KEY = "lume-menta-theme";
const DEFAULT_THEME: Theme = "dark";

function readStoredTheme(): Theme {
  const stored = localStorage.getItem(STORAGE_KEY);
  const isLight = stored === "light";

  return isLight ? "light" : DEFAULT_THEME;
}

type ThemeState = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
};

export const useThemeStore = create<ThemeState>()((set) => ({
  theme: readStoredTheme(),

  setTheme: (theme) => {
    localStorage.setItem(STORAGE_KEY, theme);
    document.documentElement.dataset.theme = theme;
    set({ theme });
  },
}));
