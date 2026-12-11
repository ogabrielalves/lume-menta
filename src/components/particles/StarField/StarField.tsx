import { STARS } from "@/utils/stars";

const GLOW_MIN_SIZE = 2;

export function StarField() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ opacity: "var(--star-visibility)" }}
    >
      {STARS.map((star, index) => {
        const hasGlow = star.size >= GLOW_MIN_SIZE;

        return (
          <span
            key={index}
            className="absolute animate-twinkle rounded-full bg-star"
            style={{
              left: `${star.left}%`,
              top: `${star.top}%`,
              width: star.size,
              height: star.size,
              opacity: star.opacity,
              animationDuration: `${star.duration}s`,
              animationDelay: `${star.delay}s`,
              boxShadow: hasGlow ? `0 0 ${star.size * 4}px rgb(255 255 255 / 0.9)` : undefined,
            }}
          />
        );
      })}
    </div>
  );
}
