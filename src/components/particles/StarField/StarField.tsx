import { STARS } from "@/utils/stars";

export function StarField() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ opacity: "var(--star-visibility)" }}
    >
      {STARS.map((star, index) => (
        <span
          key={index}
          className="absolute animate-twinkle rounded-full"
          style={{
            left: `${star.left}%`,
            top: `${star.top}%`,
            width: star.size,
            height: star.size,
            backgroundColor: `rgb(255 255 255 / ${star.alpha})`,
            animationDuration: `${star.duration}s`,
            animationDelay: `${star.delay}s`,
            boxShadow: star.hasGlow
              ? `0 0 18px 3px rgb(255 255 255 / ${star.alpha / 2})`
              : undefined,
          }}
        />
      ))}
    </div>
  );
}
