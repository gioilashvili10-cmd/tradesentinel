import type { ThemePrefs } from "@/lib/theme-preferences";

/**
 * Live, self-contained mock of the app (sidebar + metric cards + trade table)
 * rendered entirely from the *unsaved* theme prefs so the user can judge a
 * palette before committing it. All colors are inlined from `prefs` on
 * purpose — this panel must not inherit the currently-applied CSS variables.
 */
export function ThemeMockPreview({ prefs }: { prefs: ThemePrefs }) {
  const {
    uiAccent,
    metricAccent,
    negColor,
    textColor,
    bgColor,
    bgAscent,
    bgDescent,
    appGradient,
    neonGlow,
    glowIntensity,
    showGrid,
  } = prefs;
  const k = glowIntensity / 100;
  const alpha = (base: number) =>
    Math.round(Math.min(1, base * k) * 255)
      .toString(16)
      .padStart(2, "0");

  const surface = appGradient
    ? `linear-gradient(180deg, ${bgAscent} 0%, ${bgDescent} 100%)`
    : bgColor;
  const glow = (hex: string, px: number) => (neonGlow ? `0 0 ${px}px ${hex}${alpha(0.4)}` : "none");
  const textGlow = (hex: string) => (neonGlow ? `0 0 12px ${hex}${alpha(0.35)}` : "none");

  const rows = [
    { sym: "MNQ", side: "BUY", pnl: "+$440.00", pos: true },
    { sym: "ES", side: "SELL", pnl: "-$90.00", pos: false },
    { sym: "MES", side: "BUY", pnl: "+$254.00", pos: true },
  ];

  return (
    <div
      className="relative overflow-hidden rounded-2xl border transition-all duration-500"
      style={{
        borderColor: `${uiAccent}44`,
        background: surface,
        color: textColor,
        boxShadow: appGradient ? `0 18px 50px -22px ${uiAccent}${alpha(0.4)}` : "none",
      }}
    >
      {/* accent aura + optional grid, mirroring the real app atmosphere */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{ background: `radial-gradient(120% 80% at 50% 0%, ${uiAccent}2e, transparent 70%)` }}
      />
      {showGrid && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `linear-gradient(${uiAccent}14 1px, transparent 1px), linear-gradient(90deg, ${uiAccent}14 1px, transparent 1px)`,
            backgroundSize: "1.75rem 1.75rem",
            maskImage: "radial-gradient(closest-side, black, transparent 85%)",
          }}
        />
      )}

      <div className="relative flex min-h-[14.25rem]">
        {/* Sidebar */}
        <div
          className="hidden w-32 shrink-0 flex-col gap-1.5 border-r p-3 sm:flex"
          style={{ borderColor: `${uiAccent}26`, background: `${bgDescent}b3` }}
        >
          <div className="mb-2 flex items-center gap-2">
            <span
              className="flex h-6 w-6 items-center justify-center rounded-md border text-[0.625rem] font-extrabold"
              style={{
                borderColor: `${uiAccent}66`,
                background: `${uiAccent}22`,
                color: uiAccent,
                boxShadow: glow(uiAccent, 12),
              }}
            >
              TS
            </span>
            <span className="text-[0.625rem] font-bold tracking-tight">Realm</span>
          </div>
          {["Dashboard", "Log Trade", "Calendar", "Insights"].map((item, i) => (
            <div
              key={item}
              className="relative rounded-md px-2 py-1.5 text-[0.625rem] font-semibold"
              style={
                i === 0
                  ? { background: `${uiAccent}1f`, color: uiAccent, textShadow: textGlow(uiAccent) }
                  : { color: `${textColor}a6` }
              }
            >
              {i === 0 && (
                <span
                  className="absolute left-0 top-1/2 h-3.5 w-[2px] -translate-y-1/2 rounded-r"
                  style={{ background: uiAccent, boxShadow: glow(uiAccent, 10) }}
                />
              )}
              {item}
            </div>
          ))}
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[0.8125rem] font-extrabold tracking-tight">Realm</div>
              <div className="text-[0.5625rem] uppercase tracking-[0.18em]" style={{ color: `${textColor}8c` }}>
                Live theme preview
              </div>
            </div>
            <span
              className="shrink-0 rounded-lg px-2.5 py-1 text-[0.625rem] font-extrabold"
              style={{
                background: `${uiAccent}26`,
                border: `1px solid ${uiAccent}59`,
                color: uiAccent,
                boxShadow: glow(uiAccent, 16),
              }}
            >
              + Add Trade
            </span>
          </div>

          {/* Metric cards */}
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { label: "Net P&L", value: "+$1,113", color: metricAccent },
              { label: "Win Rate", value: "53.8%", color: metricAccent },
              { label: "Max DD", value: "-$310", color: negColor },
            ].map((m) => (
              <div
                key={m.label}
                className="min-w-0 rounded-lg border p-2"
                style={{
                  borderColor: `${uiAccent}24`,
                  background: `${bgColor}99`,
                }}
              >
                <div
                  className="truncate text-[0.5rem] font-semibold uppercase tracking-[0.16em]"
                  style={{ color: `${textColor}8c` }}
                >
                  {m.label}
                </div>
                <div
                  className="mt-1 truncate text-[0.9375rem] font-extrabold tracking-tight tabular-nums"
                  style={{ color: m.color, textShadow: textGlow(m.color) }}
                >
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          {/* Trade table */}
          <div
            className="mt-2.5 overflow-hidden rounded-lg border"
            style={{ borderColor: `${uiAccent}24`, background: `${bgColor}99` }}
          >
            <div
              className="grid grid-cols-3 px-2.5 py-1.5 text-[0.5rem] font-semibold uppercase tracking-[0.16em]"
              style={{ color: `${textColor}80`, borderBottom: `1px solid ${uiAccent}1f` }}
            >
              <span>Symbol</span>
              <span>Side</span>
              <span className="text-right">Net P&amp;L</span>
            </div>
            {rows.map((r, i) => (
              <div
                key={r.sym}
                className="grid grid-cols-3 items-center px-2.5 py-1.5 text-[0.625rem] font-bold"
                style={{ borderTop: i ? `1px solid ${uiAccent}14` : undefined }}
              >
                <span>{r.sym}</span>
                <span style={{ color: `${textColor}a6` }}>{r.side}</span>
                <span
                  className="text-right tabular-nums"
                  style={{
                    color: r.pos ? metricAccent : negColor,
                    textShadow: textGlow(r.pos ? metricAccent : negColor),
                  }}
                >
                  {r.pnl}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className="relative flex justify-end px-3.5 pb-2.5 pt-2 text-[0.5625rem] font-semibold uppercase tracking-widest"
        style={{ color: `${textColor}73`, borderTop: `1px solid ${uiAccent}14` }}
      >
        {appGradient ? "Gradient active" : "Flat background"}
      </div>
    </div>
  );
}
