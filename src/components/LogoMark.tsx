/**
 * Essence brand mark: the matte soft-triangle 3D mark. Two raster variants (transparent background): the original black one for
 * light canvases and a pale one for dark canvases. `tone="auto"` follows the app canvas (html.light-canvas); force "dark" / "light"
 * where the surface behind the mark is fixed. `size` / `className` set the box; the image is never stretched.
 */
export function LogoMark({ className, size, style, tone = "auto" }: { className?: string; size?: number; style?: React.CSSProperties; tone?: "auto" | "dark" | "light" }) {
  const common = { width: size, height: size, style, alt: "", "aria-hidden": true, draggable: false, decoding: "async" as const };
  return (
    <>
      {tone !== "light" && <img src="/logo-mark.webp" className={`lm-img lm-d ${className ?? ""}`} data-tone={tone} {...common} />}
      {tone !== "dark" && <img src="/logo-mark-light.webp" className={`lm-img lm-l ${className ?? ""}`} data-tone={tone} {...common} />}
    </>
  );
}
