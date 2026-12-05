export type LogoProps = {
  size: number;
};

export function Logo({ size }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className="block shrink-0"
    >
      <path d="M34 94C32 56 58 30 98 30C100 70 76 96 34 94Z" fill="var(--color-accent)" />
      <path d="M44 84C56 68 68 56 84 44" stroke="var(--color-panel)" strokeWidth="7" />
      <path
        d="M36 24L39.5 32.5L48 36L39.5 39.5L36 48L32.5 39.5L24 36L32.5 32.5Z"
        fill="var(--color-accent)"
      />
    </svg>
  );
}
