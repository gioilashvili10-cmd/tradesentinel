/**
 * A pine garland wrapped around the card it is placed in (the card must be `position: relative`).
 *
 * A picture, not a live scene: the 3D garland (needles, baubles, cones, snow, bulbs) was rendered ahead of time, so it
 * arrives with the page and costs the visitor's computer nothing to build. There is one rendering per card shape,
 * stretched the last few percent to fit. Only the bulbs twinkle, and they stand still for people who asked for
 * reduced motion or have the lite mode on. The three.js scene these were rendered from is in git history (garland3d.ts).
 */

const PAD = "2.5rem"; // room around the card that the pictures were rendered with (40px at the full-size root font)

// [left %, top %, colour] of every bulb, per picture
const LIGHTS: Record<"desk" | "tab" | "phone" | "mini", [number, number, string][]> = {
  desk: [[40.57, 10.73, "#ffc678"], [53.28, 10.57, "#ffd3dc"], [66.94, 9.88, "#d6e8ff"], [90.82, 51.57, "#d6e8ff"], [90.57, 64.14, "#ffe2a6"], [89.16, 75.1, "#ffc678"], [59.62, 92.84, "#ffc678"], [46.52, 91.02, "#ffd3dc"], [33.48, 93.18, "#d6e8ff"], [24.04, 92.51, "#ffe2a6"], [9.74, 37.76, "#d6e8ff"], [9.84, 47.03, "#ffe2a6"], [9.14, 56.74, "#ffc678"]],
  tab: [[27.22, 12.65, "#ffc678"], [35.98, 12.81, "#ffd3dc"], [44.93, 9.48, "#d6e8ff"], [59.49, 12.29, "#ffe2a6"], [67.01, 10.96, "#ffc678"], [75.55, 12.37, "#ffd3dc"], [82.64, 10.92, "#d6e8ff"], [89.61, 10.45, "#ffe2a6"], [93.83, 51, "#d6e8ff"], [93.66, 63.42, "#ffe2a6"], [92.71, 74.26, "#ffc678"], [72.91, 94.2, "#ffc678"], [64.1, 92.82, "#ffd3dc"], [55.2, 92.73, "#d6e8ff"], [48.98, 91.6, "#ffe2a6"], [41.8, 91.99, "#ffc678"], [26.45, 93.31, "#ffd3dc"], [10.41, 92.6, "#d6e8ff"], [6.55, 37.34, "#d6e8ff"], [6.62, 46.5, "#ffe2a6"], [6.15, 56.11, "#ffc678"]],
  phone: [[47.38, 9.69, "#ffc678"], [62.23, 11.14, "#ffd3dc"], [77.98, 8.94, "#d6e8ff"], [89.29, 49.97, "#d6e8ff"], [89, 62.15, "#ffe2a6"], [87.35, 72.77, "#ffc678"], [89.14, 84.73, "#ffd3dc"], [52.82, 92.37, "#ffc678"], [37.64, 92.19, "#ffd3dc"], [22.26, 92.8, "#d6e8ff"], [11.36, 36.6, "#d6e8ff"], [11.48, 45.57, "#ffe2a6"], [10.66, 54.99, "#ffc678"], [12.09, 85.22, "#ffd3dc"]],
  mini: [[54.32, 9.68, "#ffc678"], [72.01, 10.76, "#ffd3dc"], [87.66, 48.65, "#d6e8ff"], [87.32, 60.5, "#ffe2a6"], [85.42, 70.84, "#ffc678"], [87.48, 82.48, "#ffd3dc"], [45.99, 92.76, "#ffc678"], [28.22, 92.32, "#ffd3dc"], [13.09, 35.62, "#d6e8ff"], [13.24, 44.36, "#ffe2a6"], [12.29, 53.53, "#ffc678"]],
};

export function Garland() {
  return (
    <div aria-hidden className="es-garland" style={{ position: "absolute", left: `-${PAD}`, top: `-${PAD}`, width: `calc(100% + ${PAD} * 2)`, height: `calc(100% + ${PAD} * 2)`, pointerEvents: "none", zIndex: 4 }}>
      <style>{`
        @keyframes es-gl-twinkle { 0%, 100% { opacity: .1; transform: scale(.7); } 50% { opacity: .85; transform: scale(1.2); } }
        .es-garland picture, .es-garland img.es-gl-art { display: block; width: 100%; height: 100%; max-width: none; }
        .es-gl-light { position: absolute; width: 1.125rem; height: 1.125rem; margin: -0.5625rem 0 0 -0.5625rem; border-radius: 50%; }
        .es-gl-set { display: none; } .es-gl-set.is-desk { display: block; }
        @media (max-width: 820px) { .es-gl-set.is-desk { display: none; } .es-gl-set.is-tab { display: block; } }
        @media (max-width: 479px) { .es-gl-set.is-tab { display: none; } .es-gl-set.is-phone { display: block; } }
        @media (max-width: 359px) { .es-gl-set.is-phone { display: none; } .es-gl-set.is-mini { display: block; } }
        html.perf-lite .es-gl-light { animation: none !important; opacity: .55; }
        @media (prefers-reduced-motion: reduce) { .es-gl-light { animation: none !important; opacity: .55; } }
      `}</style>
      <picture>
        <source media="(max-width: 359px)" srcSet="/landing/garland/mini.webp" />
        <source media="(max-width: 479px)" srcSet="/landing/garland/phone.webp" />
        <source media="(max-width: 820px)" srcSet="/landing/garland/tab.webp" />
        <img className="es-gl-art" src="/landing/garland/desk.webp" alt="" draggable={false} decoding="async" />
      </picture>
      {(Object.keys(LIGHTS) as (keyof typeof LIGHTS)[]).map((k) => (
        <div key={k} className={`es-gl-set is-${k}`}>
          {LIGHTS[k].map(([x, y, c], i) => (
            <span
              key={i}
              className="es-gl-light"
              style={{
                left: `${x}%`,
                top: `${y}%`,
                background: `radial-gradient(circle, ${c} 0%, ${c}aa 28%, ${c}00 70%)`,
                animation: `es-gl-twinkle ${2.4 + (i % 5) * 0.5}s ease-in-out ${(i * 0.41) % 2.6}s infinite`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
