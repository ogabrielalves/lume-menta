import type { ReactNode } from "react";

const ICON_PATHS = {
  home: <path d="M3.8 10.8 12 4.2l8.2 6.6v8.8H3.8z" />,
  tables: <path d="M3.6 5.4h16.8v4.3H3.6zM3.6 11.9h16.8v6.7H3.6zM9.6 11.9v6.7" />,
  table: <path d="M3.6 5.4h13.1l3.7 3.7v9.5H3.6zM3.6 9.9h16.8M9.6 9.9v8.7" />,
  columns: <path d="M3.6 5.4h16.8v13.2H3.6zM9.2 5.4v13.2M14.8 5.4v13.2" />,
  code: <path d="M3.6 5.4h16.8v13.2H3.6zM3.6 9.2h16.8M6.6 12.2l2.6 2.3-2.6 2.3M11.4 16.8h5.6" />,
  diagram: (
    <path d="M3.4 4.4h6.4v4.8H3.4zM14.2 9.6h6.4v4.8h-6.4zM3.4 14.8h6.4v4.8H3.4zM9.8 6.8h4.4v4.4M9.8 17.2h4.4v-4.4" />
  ),
  stack: <path d="M12 3.8 20.6 8 12 12.2 3.4 8zM3.4 12l8.6 4.2L20.6 12M3.4 16l8.6 4.2L20.6 16" />,
  layers: <path d="M3.6 5.4h16.8v4.2H3.6zM3.6 12.1h16.8v6.5H3.6zM7.2 12.1v6.5" />,
  book: (
    <path d="M4.4 4.6h6.2a1.4 1.4 0 0 1 1.4 1.4v13a2.6 2.6 0 0 0-2.6-1.6H4.4zM19.6 4.6h-6.2a1.4 1.4 0 0 0-1.4 1.4v13a2.6 2.6 0 0 1 2.6-1.6h5z" />
  ),
  gear: (
    <path d="M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0zM12 3.4l1.4 2.6 2.9-.5 1 2.8 2.5 1.5-1.2 2.7 1.2 2.7-2.5 1.5-1 2.8-2.9-.5L12 22.2l-1.4-2.4-2.9.5-1-2.8L4.2 16l1.2-2.7-1.2-2.7 2.5-1.5 1-2.8 2.9.5z" />
  ),
  plus: <path d="M12 4.5V19.5M4.5 12H19.5" />,
  minus: <path d="M4.5 12H19.5" />,
  close: <path d="M5.6 5.6 18.4 18.4M18.4 5.6 5.6 18.4" />,
  maximize: <path d="M5.4 5.4h13.2v13.2H5.4z" />,
  restore: <path d="M5.4 8.6h10v10h-10zM8.6 8.6V5.4h10v10h-3.2" />,
  check: <path d="M4.6 12.4 9.6 17.4 19.4 6.6" />,
  pencil: <path d="M4.6 19.4 6.2 14 16.4 3.8l3.8 3.8L10 17.8zM14 6.2l3.8 3.8" />,
  trash: (
    <path d="M4.8 7.8h14.4M9.2 7.8V4.6h5.6v3.2M6.6 7.8 7.8 19.4h8.4L17.4 7.8M10.4 11v5M13.6 11v5" />
  ),
  copy: <path d="M8.4 8.4h11.2v11.2H8.4zM4.4 15.6V4.4h11.2" />,
  download: <path d="M12 4.4v10.2M7.6 10.2 12 14.6l4.4-4.4M4.4 19.6h15.2" />,
  refresh: <path d="M20.2 12a8.2 8.2 0 1 1-2.6-6M20.4 4.2v5.6h-5.6" />,
  play: <path d="M7.6 4.8 19.4 12 7.6 19.2z" />,
  search: <path d="M16.1 16.1 20.5 20.5M16.6 10.3A6.3 6.3 0 1 1 4 10.3a6.3 6.3 0 0 1 12.6 0z" />,
  filter: <path d="M3.6 5.4h16.8L13.6 13v5.4l-3.2 2V13z" />,
  sort: <path d="M4.4 7.4h11M4.4 12h7.5M4.4 16.6h4M16.6 8.6v10M13.6 15.6l3 3 3-3" />,
  pin: <path d="M8.6 3.8h6.8v6.2l2.6 3.4H6l2.6-3.4zM12 13.4v6.8" />,
  eye: (
    <path d="M2.6 12S6.6 5.6 12 5.6 21.4 12 21.4 12 17.4 18.4 12 18.4 2.6 12 2.6 12zM14.8 12a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0z" />
  ),
  eyeOff: (
    <path d="M4.4 4.4 19.6 19.6M9.6 6.1A9 9 0 0 1 12 5.6C17.4 5.6 21.4 12 21.4 12a15 15 0 0 1-3 3.6M6.4 8.2A15 15 0 0 0 2.6 12S6.6 18.4 12 18.4a9 9 0 0 0 3.6-.8" />
  ),
  sigma: <path d="M17.4 5.4H6.6l5.6 6.6-5.6 6.6h10.8" />,
  dots: <path d="M5.6 10.6h2.8v2.8H5.6zM10.6 10.6h2.8v2.8h-2.8zM15.6 10.6h2.8v2.8h-2.8z" />,
  bolt: <path d="M13.4 3.4 6.2 13.4h4.6l-1.2 7.2 8.2-10.4h-4.6z" />,
  connection: (
    <path d="M6.2 10.4a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8zM17.8 19.4a2.9 2.9 0 1 0 0-5.8 2.9 2.9 0 0 0 0 5.8zM8.4 9.2C11 13 13.4 15.4 16.2 16.4" />
  ),
  plug: <path d="M9 3.6v5.4M15 3.6v5.4M5.8 9h12.4v2.4a6.2 6.2 0 0 1-12.4 0zM12 17.6v2.8" />,
  link: (
    <path d="M9.6 14.4 14.4 9.6M11 7.4 13.4 5a4.1 4.1 0 0 1 5.8 5.8l-2.4 2.4M13 16.6l-2.4 2.4A4.1 4.1 0 0 1 4.8 13.2L7.2 10.8" />
  ),
  key: (
    <path d="M9.6 14.4a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8zM12.2 9.4 20.4 4M16.6 7.6l2.2 2.2M18.8 6.2l2.2 2.2" />
  ),
  lock: <path d="M4.8 11.2h14.4v8.4H4.8zM8.2 11.2V8.4a3.8 3.8 0 0 1 7.6 0v2.8M12 14.4v2.2" />,
  tunnel: <path d="M3.4 19.6V12a8.6 8.6 0 0 1 17.2 0v7.6M8.6 19.6V12a3.4 3.4 0 0 1 6.8 0v7.6" />,
  braces: (
    <path d="M10 4.4H7.8a1.4 1.4 0 0 0-1.4 1.4v4L4.4 12l2 2.2v4a1.4 1.4 0 0 0 1.4 1.4H10M14 4.4h2.2a1.4 1.4 0 0 1 1.4 1.4v4l2 2.2-2 2.2v4a1.4 1.4 0 0 1-1.4 1.4H14" />
  ),
  grid: <path d="M3.6 5.4h16.8v13.2H3.6zM3.6 11.9h16.8M9.2 5.4v13.2M14.8 5.4v13.2" />,
  rows: <path d="M3.6 5.4h16.8v4H3.6zM3.6 14.6h16.8v4H3.6z" />,
  clock: <path d="M20.3 12a8.3 8.3 0 1 1-16.6 0 8.3 8.3 0 0 1 16.6 0zM12 7.2V12l3.4 2.4" />,
  back: <path d="M14.4 5.4 7.8 12 14.4 18.6" />,
  next: <path d="M9.6 5.4 16.2 12 9.6 18.6" />,
  up: <path d="M5.4 14.4 12 7.8 18.6 14.4" />,
  chevronDown: <path d="M5.4 9.6 12 16.2 18.6 9.6" />,
  updown: <path d="M12 4.5 12 19.5M8 8.5 12 4.5 16 8.5M8 15.5 12 19.5 16 15.5" />,
  arrow: <path d="M4.6 12h14M13.4 6.6 18.8 12l-5.4 5.4" />,
  okCircle: <path d="M20.3 12a8.3 8.3 0 1 1-16.6 0 8.3 8.3 0 0 1 16.6 0zM8 12.2l2.8 2.8 5.2-5.6" />,
  errorCircle: (
    <path d="M20.3 12a8.3 8.3 0 1 1-16.6 0 8.3 8.3 0 0 1 16.6 0zM9.2 9.2l5.6 5.6M14.8 9.2l-5.6 5.6" />
  ),
  warning: <path d="M12 4.2 20.8 19.6H3.2zM12 9.8v4.6M12 16.8v1.2" />,
  info: <path d="M20.3 12a8.3 8.3 0 1 1-16.6 0 8.3 8.3 0 0 1 16.6 0zM12 11v5.6M12 7.6v1.2" />,
  bell: (
    <path d="M6.2 10.6a5.8 5.8 0 0 1 11.6 0v4.2l1.9 2.9H4.3l1.9-2.9zM9.5 17.7a2.5 2.5 0 0 0 5 0" />
  ),
  moon: <path d="M19.6 15.4A8.4 8.4 0 0 1 8.6 4.4a8.6 8.6 0 1 0 11 11z" />,
  globe: (
    <path d="M20.6 12a8.6 8.6 0 1 1-17.2 0 8.6 8.6 0 0 1 17.2 0zM3.4 12h17.2M12 3.4c2.2 2.4 3.3 5.3 3.3 8.6s-1.1 6.2-3.3 8.6c-2.2-2.4-3.3-5.3-3.3-8.6S9.8 5.8 12 3.4z" />
  ),
  sun: (
    <path d="M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 3.4v2.4M12 18.2v2.4M3.4 12h2.4M18.2 12h2.4M6 6l1.7 1.7M16.3 16.3 18 18M6 18l1.7-1.7M16.3 7.7 18 6" />
  ),
  cut: <path d="M4.4 4.4 19.6 19.6M19.6 4.4 4.4 19.6" />,
  json: (
    <path d="M10 4.4H7.8a1.4 1.4 0 0 0-1.4 1.4v4L4.4 12l2 2.2v4a1.4 1.4 0 0 0 1.4 1.4H10M14 4.4h2.2a1.4 1.4 0 0 1 1.4 1.4v4l2 2.2-2 2.2v4a1.4 1.4 0 0 1-1.4 1.4H14" />
  ),
  server: <path d="M3.6 5.4h16.8v4.2H3.6zM3.6 12.1h16.8v6.5H3.6zM7.2 12.1v6.5" />,
  shield: <path d="M12 3.8 19.6 6.6v5.4c0 4.4-3 7.2-7.6 8.4-4.6-1.2-7.6-4-7.6-8.4V6.6z" />,
  list: <path d="M4.4 7.4h15.2M4.4 12h10M4.4 16.6h6" />,
  duplicate: <path d="M8.4 8.4h11.2v11.2H8.4zM4.4 15.6V4.4h11.2" />,
  external: <path d="M14 4.4h5.6V10M19.6 4.4 11 13M17 14v5.6H4.4V7h5.6" />,
  fit: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  type: <path d="M12 4.2l8 4.2v7.2l-8 4.2-8-4.2V8.4z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICON_PATHS;
export type IconSize = "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<IconSize, string> = {
  sm: "size-3.5",
  md: "size-4",
  lg: "size-5",
  xl: "size-6",
};

export type IconProps = {
  name: IconName;
  size?: IconSize;
  strokeWidth?: number;
};

export function Icon({ name, size = "md", strokeWidth = 1.6 }: IconProps) {
  return (
    <svg
      className={`${SIZE_CLASSES[size]} shrink-0`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}
