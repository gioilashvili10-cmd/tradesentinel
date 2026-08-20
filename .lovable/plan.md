# Why the app feels laggy — and how to fix it

## What I measured

I loaded the running app in a headless browser and sampled frame rate plus rendering cost per page:

| Page | Frame rate | Always-on animations | Blurred layers | Glowing text elements |
|---|---|---|---|---|
| Landing `/` | 4 fps | 56 | 33 | 142 |
| Dashboard | 3 fps | 57 | 33 | 142 |
| Discipline | 6 fps | 33 | 31 | 36 |
| Log | 6 fps | 6 | 18 | 56 |

The sandbox has no GPU so absolute numbers are worse than on your machine, but the pattern is real and matches what you feel: the pages that never stop animating are the pages that stutter.

## Root causes (confirmed in the code)

1. **Too many infinite animations running at once.** `src/styles.css` has 100+ animation declarations, ~60 of them `infinite` (aurora drifts, scanlines, conic-gradient spins, marquees, halo breathing, shimmer, orbits). Many run simultaneously and forever, even when off-screen.
2. **Stacked `backdrop-blur` panels.** Around 30 blurred surfaces per page (cards, sidebar, modals, overlays). Backdrop blur is the single most expensive common CSS effect, and it re-blurs every frame while anything behind it animates.
3. **Neon glow on every number.** ~142 elements per page carry multi-layer `text-shadow` glow stacks. Each layer is a separate paint pass, and they animate on transition.
4. **Animated conic gradients and big blurred divs** (goals ring, beam spin, aurora blobs) force full-area repaints instead of GPU-composited transforms.

## Fix plan (no visual downgrade, just cheaper)

**1. Pause off-screen animation**
Add a shared `useInView` gate so aurora/scanline/orbit decorations only animate while their section is on screen, and pause all decorative animation when the browser tab is hidden.

**2. Budget the always-on effects**
Keep at most 2-3 ambient animated layers per page. Merge duplicate aurora/glow layers, delete redundant ones, and convert animations that currently animate `background-position`, `filter`, or gradients into `transform`/`opacity` animations (GPU-composited, no repaint).

**3. Reduce blur cost**
Replace most `backdrop-blur` card surfaces with a solid/semi-solid tinted background that looks identical over the app's dark backdrop; keep real blur only for modals, the sidebar, and the sticky header. Lower blur radii where kept.

**4. Make the neon glow cheap**
Collapse the multi-layer `text-shadow` stack into 2 layers, apply the glow only to hero/primary metrics rather than every number, and remove `text-shadow` from the transition list so hover no longer re-paints glows.

**5. Performance switch in Settings → Appearance**
Add a "Performance mode" toggle (auto-enabled when the device reports few CPU cores or `prefers-reduced-motion`) that disables ambient animations and blur globally via a `html.perf-lite` class, reusing the existing `html.no-glow` pattern.

**6. Lighter data-heavy pages**
Journal/Trade details render inline base64 screenshots at full size; render them via sized thumbnails and load the full image only when opened, so large trade lists stop hammering memory and decode time.

**7. Verify**
Re-run the same frame-rate measurement on `/`, `/dashboard`, `/discipline`, `/log`, `/calendar` after the changes and report before/after numbers.

## Technical notes

- Files touched: `src/styles.css` (animation/glow/blur budget, `perf-lite` variant), a new `src/hooks/use-in-view.ts`, decorative wrappers in `src/routes/index.tsx`, `dashboard.tsx`, `discipline.tsx`, `zen.tsx`, `src/components/settings/AppearanceSection.tsx` + `src/lib/theme-preferences.tsx` for the toggle, and the journal image components for thumbnails.
- No layout, color, or content changes — the visual direction (neon green, dark glass, current composition) stays exactly as-is.
