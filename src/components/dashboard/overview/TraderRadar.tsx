import type { Trade } from "@/lib/trades";
import { radarAxes } from "./dashStats";

const CX = 150, CY = 104, R = 76;
const point = (i: number, f: number): [number, number] => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
  return [CX + Math.cos(a) * R * f, CY + Math.sin(a) * R * f];
};
const poly = (fs: number[]) => fs.map((f, i) => point(i, f).map((n) => n.toFixed(1)).join(",")).join(" ");

export function TraderRadar({ trades }: { trades: Trade[] }) {
  const axes = radarAxes(trades);
  const shape = axes.map((a) => (a.value ?? 0) / 100);
  return (
    <section className="premium-card db-card db-pad db-radar-card" aria-label="Trader radar">
      <h3>Trader Radar</h3>
      <p className="db-sub">Multi-dimensional performance analysis</p>
      <svg className="db-radar" viewBox="0 0 300 200" role="img" aria-label={axes.map((a) => `${a.label.join(" ")}: ${a.value === null ? "no data" : Math.round(a.value)}`).join(", ")}>
        {[1, 0.75, 0.5, 0.25].map((f) => <polygon key={f} className="db-web" points={poly([f, f, f, f, f])} />)}
        {axes.map((_, i) => <line key={i} className="db-web" x1={CX} y1={CY} x2={point(i, 1)[0]} y2={point(i, 1)[1]} />)}
        {trades.length > 0 && (
          <>
            <polygon className="db-shape" points={poly(shape)} />
            {axes.map((a, i) => a.value !== null && (
              <circle key={i} className="db-dot" cx={point(i, shape[i])[0]} cy={point(i, shape[i])[1]} r="3.2">
                <title>{`${a.label.join(" ")}: ${Math.round(a.value)} / 100. ${a.hint}`}</title>
              </circle>
            ))}
          </>
        )}
        {axes.map((a, i) => {
          const [x, y] = point(i, 1);
          const side = i === 0 ? "middle" : i < 3 ? "start" : "end";
          const dx = i === 0 ? 0 : i < 3 ? 6 : -6;
          const dy = i === 0 ? -9 : i === 2 || i === 3 ? 14 : a.label[1] ? -3 : 3;
          return (
            <text key={i} x={x + dx} y={y + dy} textAnchor={side}>
              <title>{`${a.value === null ? "Not enough data yet" : `${Math.round(a.value)} / 100`}. ${a.hint}`}</title>
              <tspan x={x + dx}>{a.label[0]}</tspan>
              {a.label[1] && <tspan x={x + dx} dy="11">{a.label[1]}</tspan>}
            </text>
          );
        })}
      </svg>
    </section>
  );
}
