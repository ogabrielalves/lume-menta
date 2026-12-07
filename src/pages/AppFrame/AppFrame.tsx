import { useState } from "react";
import type { ReactNode } from "react";
import { NavRail } from "@/components/organisms/NavRail";
import type { NavRailItem } from "@/components/organisms/NavRail";
import { TopBar } from "@/components/organisms/TopBar";
import { AppShell } from "@/components/templates/AppShell";
import { useTranslation } from "@/hooks/useTranslation";
import type { MessageKey } from "@/locales";
import { useThemeStore } from "@/stores/themeStore";
import { LanguageModal } from "./LanguageModal";

export type NavId = "home" | "tables" | "saved" | "structure" | "diagram";

export type AppFrameProps = {
  crumbs: string[];
  activeNav: NavId | null;
  highlightedNavs?: NavId[];
  onNavigate: Partial<Record<NavId, () => void>>;
  topBarActions?: ReactNode;
  background?: ReactNode;
  children: ReactNode;
};

const NAV_ITEMS: { id: NavId; icon: NavRailItem["icon"]; label: MessageKey }[] = [
  { id: "home", icon: "home", label: "nav.home" },
  { id: "tables", icon: "tables", label: "nav.tables" },
  { id: "saved", icon: "book", label: "nav.savedQueries" },
  { id: "structure", icon: "columns", label: "nav.structure" },
  { id: "diagram", icon: "diagram", label: "nav.diagram" },
];

export function AppFrame({
  crumbs,
  activeNav,
  highlightedNavs = [],
  onNavigate,
  topBarActions,
  background,
  children,
}: AppFrameProps) {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const isDark = theme === "dark";
  const { t } = useTranslation();
  const [isLanguageOpened, setIsLanguageOpened] = useState(false);

  const items: NavRailItem[] = NAV_ITEMS.map((item) => {
    const handler = onNavigate[item.id];

    return {
      id: item.id,
      icon: item.icon,
      label: t(item.label),
      isActive: item.id === activeNav || highlightedNavs.includes(item.id),
      isDisabled: handler === undefined,
      onSelect: () => handler?.(),
    };
  });

  const footerItems: NavRailItem[] = [
    {
      id: "language",
      icon: "globe",
      label: t("language.open"),
      onSelect: () => setIsLanguageOpened(true),
    },
    {
      id: "theme",
      icon: isDark ? "sun" : "moon",
      label: isDark ? t("theme.toLight") : t("theme.toDark"),
      onSelect: () => setTheme(isDark ? "light" : "dark"),
    },
  ];

  return (
    <AppShell
      rail={<NavRail label={t("nav.main")} items={items} footerItems={footerItems} />}
      topBar={<TopBar crumbs={crumbs}>{topBarActions}</TopBar>}
      background={background}
    >
      {children}
      {isLanguageOpened && <LanguageModal onClose={() => setIsLanguageOpened(false)} />}
    </AppShell>
  );
}
