# Fix Zen Zone breathing pattern (4 · 7 · 8)

The Zen Zone breathing exercise currently runs a 4 · 8 · 4 pattern with generic instructions. Switch it to the classic relaxation pattern you described: 4s inhale through the nose, 7s hold, then a forceful exhale (8s, mouth, "whoosh").

## What changes

- Inhale: 4s — "Breathe in quietly through your nose"
- Hold: 7s — "Hold — let your system settle"
- Exhale: 8s — "Exhale forcefully through your mouth (whoosh)"
- All copy showing "4 · 8 · 4" updates to "4 · 7 · 8": the card heading on the Zen page, the pattern stat tile, and the idle helper line ("4s in through the nose · 7s hold · 8s forceful exhale").

## Animation / behaviour

- Circle grows over the full 4s inhale, stays expanded during the 7s hold, and contracts over the 8s exhale so the visual matches the timing exactly.
- Exhale gets a slightly sharper easing (fast release then settle) to reflect the forceful outward breath, instead of the current symmetric ease-in-out.
- Fix a timing bug in the countdown: the phase length for the next phase is read from stale state, which can show the wrong starting number when phases have different lengths (harmless at 4·8·4, visible at 4·7·8). Rework the tick so each phase always starts at its own duration.
- Start / Pause / Reset, cycle counting, and session recording keep working as-is.

## Technical detail

- `src/components/zen/BreathingExercise.tsx`: update `SEQUENCE` durations/instructions, per-phase transition duration and easing, idle text, pattern tile, and the interval logic that advances phases.
- `src/routes/zen.tsx`: update the "Box Breathing · 4 · 8 · 4" heading to "Relaxation Breathing · 4 · 7 · 8".
