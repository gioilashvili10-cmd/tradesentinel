# Fix the blank black browser tab icon

The tab icon currently comes from a tiny inline SVG (a cyan shield on a near-black square) defined in the root route. At 16px in a dark browser tab it reads as an empty black square, which is what you're seeing next to the other sites' logos.

## What changes

Replace it with the uploaded Trade Sentinel shield logo:

1. Crop the uploaded logo to a tight square around the neon shield mark (dropping the wordmark and most of the dark padding, so the mark fills the icon).
2. Save it as a real file in `public/` (`favicon.png`, plus a 180px `apple-touch-icon.png` for iOS/bookmark tiles). Favicons must be actual files, not CDN pointers.
3. Update the `links` in `src/routes/__root.tsx`: remove the inline SVG data-URI icon and point `rel="icon"` at `/favicon.png` (with `rel="apple-touch-icon"` added).
4. Delete the now-unused `FAVICON` constant.

## Notes

- The dark background is kept so the green shield stays visible on light browser themes too; contrast comes from the neon mark filling the frame instead of a small centered glyph.
- Browsers cache favicons aggressively — a hard refresh may be needed to see it immediately.
- No other UI, sidebar logo, or theme code is touched.
