import type { ReactNode } from "react";
import { NavRail } from "@/components/organisms/NavRail";
import type { NavRailItem } from "@/components/organisms/NavRail";
import { TopBar } from "@/components/organisms/TopBar";
import { AppShell } from "@/components/templates/AppShell";
import { useThemeStore } from "@/stores/themeStore";

export type NavId = "home" | "tables" | "queries" | "saved" | "structure" | "diagram";

export type AppFrameProps = {
  crumbs: string[];
  activeNav: NavId | null;
  highlightedNavs?: NavId[];
  onNavigate: Partial<Record<NavId, () => void>>;
  topBarActions?: ReactNode;
  background?: ReactNode;
  children: ReactNode;
};

const NAV_ITEMS: { id: NavId; icon: NavRailItem["icon"]; label: string }[] = [
  { id: "home", icon: "home", label: "Início" },
  { id: "tables", icon: "tables", label: "Tabelas" },
  { id: "queries", icon: "code", label: "Consultas" },
  { id: "saved", icon: "book", label: "Consultas salvas" },
  { id: "structure", icon: "columns", label: "Estrutura" },
  { id: "diagram", icon: "diagram", label: "Diagrama" },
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

  const items: NavRailItem[] = NAV_ITEMS.map((item) => {
    const handler = onNavigate[item.id];

    return {
      id: item.id,
      icon: item.icon,
      label: item.label,
      isActive: item.id === activeNav || highlightedNavs.includes(item.id),
      isDisabled: handler === undefined,
      onSelect: () => handler?.(),
    };
  });

  const footerItems: NavRailItem[] = [
    {
      id: "theme",
      icon: isDark ? "sun" : "moon",
      label: isDark ? "Mudar para tema claro" : "Mudar para tema escuro",
      onSelect: () => setTheme(isDark ? "light" : "dark"),
    },
  ];

  return (
    <AppShell
      rail={<NavRail items={items} footerItems={footerItems} />}
      topBar={<TopBar crumbs={crumbs}>{topBarActions}</TopBar>}
      background={background}
    >
      {children}
    </AppShell>
  );
}
