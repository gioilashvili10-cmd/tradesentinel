import { useEffect, useState } from "react";
import { Download, Monitor } from "lucide-react";
import { useIsAdmin } from "@/hooks/use-is-admin";

/** Flip to true once the first desktop release (v1.0.0) is published, so the buttons never point at a 404. */
const DESKTOP_RELEASED = false;

const BASE = "https://github.com/gioilashvili10-cmd/tradesentinel-desktop/releases/latest/download";
const LINKS = {
  win: { label: "Download for Windows", sub: "Windows 10 or later · .exe", href: `${BASE}/Trade-Sentinel-Setup.exe` },
  macArm: { label: "Download for Mac", sub: "Apple Silicon (M1–M4) · .dmg", href: `${BASE}/Trade-Sentinel-arm64.dmg` },
  macIntel: { label: "Mac with Intel chip", sub: "Intel · .dmg", href: `${BASE}/Trade-Sentinel-x64.dmg` },
};

/** Download card for the desktop app. Hidden inside the desktop app itself. */
export function DesktopAppCard() {
  const [os, setOs] = useState<"win" | "mac" | "other">("other");
  const [inApp, setInApp] = useState(false);
  const { isAdmin, ready } = useIsAdmin();
  useEffect(() => {
    const w = window as unknown as { tsDesktop?: { isDesktop?: boolean } };
    setInApp(!!w.tsDesktop?.isDesktop);
    const ua = navigator.userAgent;
    setOs(/Windows/i.test(ua) ? "win" : /Macintosh|Mac OS X/i.test(ua) ? "mac" : "other");
  }, []);
  if (inApp || !ready) return null;
  // Everyone except admins sees a teaser until paid distribution exists.
  if (!isAdmin) {
    return (
      <section className="rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
            <Monitor className="h-[1.125rem] w-[1.125rem]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[0.9375rem] font-semibold leading-tight tracking-tight">Desktop app</h2>
            <p className="mt-0.5 text-[0.75rem] text-muted-foreground">Coming soon for Windows and Mac.</p>
          </div>
        </div>
      </section>
    );
  }
  if (!DESKTOP_RELEASED) {
    return (
      <section className="rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
            <Monitor className="h-[1.125rem] w-[1.125rem]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[0.9375rem] font-semibold leading-tight tracking-tight">Desktop app <span className="ml-1 rounded-full border border-white/15 px-2 py-0.5 text-[0.625rem] font-medium uppercase tracking-wider text-muted-foreground">Admin</span></h2>
            <p className="mt-0.5 text-[0.75rem] text-muted-foreground">Not released yet — download buttons appear here after the first build.</p>
          </div>
        </div>
      </section>
    );
  }

  const primary = os === "mac" ? [LINKS.macArm, LINKS.macIntel, LINKS.win] : [LINKS.win, LINKS.macArm, LINKS.macIntel];
  return (
    <section className="rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
      <div className="flex items-center gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
          <Monitor className="h-[1.125rem] w-[1.125rem]" />
        </div>
        <div className="min-w-0">
          <h2 className="text-[0.9375rem] font-semibold leading-tight tracking-tight">Desktop app <span className="ml-1 rounded-full border border-white/15 px-2 py-0.5 text-[0.625rem] font-medium uppercase tracking-wider text-muted-foreground">Admin</span></h2>
          <p className="mt-0.5 text-[0.75rem] text-muted-foreground">Realm in its own window, for Windows and Mac. Updates itself.</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2.5">
        {primary.map((l, i) => (
          <a
            key={l.href}
            href={l.href}
            className={
              i === 0
                ? "inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-white/[0.09] px-5 text-[0.8125rem] font-medium transition-colors hover:bg-white/[0.15]"
                : "inline-flex h-10 items-center gap-2 rounded-full border border-white/10 px-4 text-[0.78125rem] text-muted-foreground transition-colors hover:border-white/25 hover:text-foreground"
            }
          >
            <Download className="h-3.5 w-3.5" />
            <span>{l.label}</span>
            <span className="hidden text-[0.6875rem] opacity-60 sm:inline">{l.sub}</span>
          </a>
        ))}
      </div>
    </section>
  );
}
