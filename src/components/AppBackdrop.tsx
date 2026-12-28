import { useEffect, useRef } from "react";
import { loadAppBg, reportAppBgError, useAppBg } from "@/lib/app-background";
import { useThemePreferences } from "@/lib/theme-preferences";

/** The user's own photo / video behind the whole app (Settings → Appearance → Custom background). */
export function AppBackdrop() {
  const bg = useAppBg();
  const { prefs } = useThemePreferences();
  const vid = useRef<HTMLVideoElement>(null);
  const active = bg.kind !== "none" && !!bg.src;

  useEffect(() => { void loadAppBg(); }, []);

  // Tells the stylesheet to make the app shell see-through.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("has-bgmedia", active);
    return () => root.classList.remove("has-bgmedia");
  }, [active]);

  // Video: play muted & looping; hold still in performance mode / reduced motion / hidden tab.
  const still = prefs.perfMode || (typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const v = vid.current;
    if (!v || bg.kind !== "video") return;
    v.muted = true;
    if (still) { v.pause(); return; }
    const go = () => { void v.play().catch(() => undefined); };
    go();
    const vis = () => (document.hidden ? v.pause() : go());
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [bg.kind, bg.src, still]);

  if (!active) return null;
  return (
    <div aria-hidden className="app-bgmedia" style={{ position: "fixed", inset: 0, zIndex: 0, overflow: "hidden", pointerEvents: "none", background: "#000" }}>
      <Layers bg={bg} video={vid} />
    </div>
  );
}

/** The photo / video and what is laid over it. Without a `video` ref the video is only a still first frame. */
function Layers({ bg, video }: { bg: ReturnType<typeof useAppBg>; video?: React.Ref<HTMLVideoElement> }) {
  const media: React.CSSProperties = {
    position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover",
    filter: bg.blur ? `blur(${bg.blur}px)` : undefined,
    transform: bg.blur ? "scale(1.08)" : undefined, // hides the soft edge blur leaves
  };
  return (
    <>
      {bg.kind === "video" ? (
        <video ref={video} key={bg.src} src={bg.src} muted loop playsInline autoPlay={!!video} preload={video ? "auto" : "metadata"} disablePictureInPicture
          style={media} onError={video ? () => reportAppBgError("This video can’t be played in your browser. Try an MP4 (H.264) or WebM.") : undefined} />
      ) : (
        <img key={bg.src} src={bg.src} alt="" draggable={false} decoding="async" style={media}
          onError={video ? () => reportAppBgError("This image couldn’t be loaded. Check the file or link.") : undefined} />
      )}
      <div style={{ position: "absolute", inset: 0, background: `rgba(var(--photo-veil, 0, 0, 0), ${bg.dim / 100})` }} />
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 40%, transparent 45%, rgba(0,0,0,.35) 100%)" }} />
    </>
  );
}

/** A still copy of the backdrop that fills its own box, for the Appearance preview. */
export function BackdropStill() {
  const bg = useAppBg();
  if (bg.kind === "none" || !bg.src) return null;
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#000" }}>
      <Layers bg={bg} />
    </div>
  );
}
