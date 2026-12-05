export type ColorDotProps = {
  color: string;
};

export function ColorDot({ color }: ColorDotProps) {
  return <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />;
}
