import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { ImageOff, Loader2 } from "lucide-react";
import { resolveImage } from "@/lib/photo-storage";
import { isStoredRef } from "@/lib/photo-refs";

/**
 * A trade screenshot. A photo that could not be loaded arrives here as its storage reference (`sb:…`): it is tried again,
 * and until it loads a small "unavailable" tile takes its place. The reference itself is never changed.
 */
export function TradeImage({ src, alt = "", className = "", ...rest }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const ref = isStoredRef(src) ? src : null;
  const [loaded, setLoaded] = useState<{ ref: string; data: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ref) return;
    let alive = true;
    setFailed(false);
    void resolveImage(ref).then((data) => {
      if (!alive) return;
      if (data) setLoaded({ ref, data });
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [ref, attempt]);

  if (!ref) return <img src={src} alt={alt} className={className} {...rest} />;
  if (loaded?.ref === ref) return <img src={loaded.data} alt={alt} className={className} {...rest} />;

  return (
    <span
      role="img"
      aria-label={failed ? "Screenshot unavailable, tap to retry" : "Loading screenshot"}
      title={failed ? "Couldn't load this screenshot. It is still saved. Tap to retry." : undefined}
      onClick={(e) => {
        e.stopPropagation();
        if (failed) setAttempt((a) => a + 1);
      }}
      className={`flex min-h-9 min-w-9 flex-col items-center justify-center gap-1 bg-muted/20 text-center text-[0.625rem] leading-tight text-muted-foreground ${className}`}
    >
      {failed ? <ImageOff className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}
    </span>
  );
}
