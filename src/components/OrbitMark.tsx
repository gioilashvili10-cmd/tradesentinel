/**
 * Essence signature motif: fine concentric orbits with small markers, drawn in the logo's geometry.
 * Static on purpose: it frames an intro or an empty state, it never competes with data.
 */
export function OrbitMark({ size = 96, className, rings = 3 }: { size?: number; className?: string; rings?: 1 | 2 | 3 }) {
  const radii = [44, 31, 18].slice(0, rings);
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} fill="none" aria-hidden="true" style={{ color: "rgba(var(--tint-rgb), 0.55)" }}>
      {radii.map((r, i) => (
        <circle key={r} cx="50" cy="50" r={r} stroke="currentColor" strokeWidth="0.6" opacity={1 - i * 0.22} strokeDasharray={i === 1 ? "1 2.2" : undefined} />
      ))}
      <circle cx="50" cy="50" r="2.2" fill="currentColor" />
      <circle cx="94" cy="50" r="1.6" fill="currentColor" />
      {rings > 1 && <circle cx="28.5" cy="23.2" r="1.3" fill="currentColor" opacity="0.8" />}
    </svg>
  );
}
