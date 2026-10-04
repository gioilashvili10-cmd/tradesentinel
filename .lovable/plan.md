# Apple-style dashboard overhaul

## Goal
Rebuild the dashboard into a balanced Apple-inspired dark interface while treating the new palette as defaults only. Any colors saved in Settings remain authoritative and continue updating the interface live.

## Implementation
- Update the default theme values to OLED black, electric green, Apple red, crisp foreground, and neutral glass surfaces without changing the existing preference storage or cloud synchronization.
- Rework Performance Overview into a weighted responsive grid where Net P/L, Win Rate, and Expectancy have stronger hierarchy, with equal-height supporting metrics.
- Standardize Institutional Analytics and the rest of the dashboard to a consistent spacing rhythm, aligned section headings, 16–18px icons, rounded icon pills, and uniform card geometry.
- Refine shared dashboard cards with translucent theme-derived surfaces, subtle neutral borders, high blur, soft elevation, and restrained accent glow.
- Add spring-like hover and press feedback while preserving reduced-motion and Performance Mode behavior.
- Remove truncation from metric descriptions and keep long values readable across phone, tablet, and desktop layouts.

## Theme compatibility
- Build every surface and interaction from semantic variables such as `--background`, `--card`, `--theme-ui-accent`, `--theme-metric-accent`, `--theme-neg-accent`, and `--tint-rgb`.
- Avoid fixed component colors, so custom background, text, metric, UI, negative, glow, gradient, and grid settings keep working.
- Preserve light-canvas contrast handling and saved user preferences.

## Verification
- Check the dashboard at desktop and mobile widths.
- Confirm equal card heights, readable values, aligned headings, and no overlap or truncation.
- Confirm changing colors in Settings still overrides all new defaults.
- Confirm the current build completes without errors.
