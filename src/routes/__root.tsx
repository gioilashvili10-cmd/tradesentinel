
import { BOOT_SCRIPT, runBootVeil, whenBooted } from "@/lib/bootVeil";
import { tuckIsland } from "@/lib/island-tuck";
import { LogoMark } from "@/components/LogoMark";
import { ConnectionError } from "@/components/ConnectionError";
import { WelcomeFlow } from "@/components/WelcomeFlow";
import { BlurBackdrop, BrandLoader } from "@/components/BrandLoader";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  useNavigate,
} from "@tanstack/react-router";
import { Fragment, lazy, memo, useCallback, useEffect, useRef, useState } from "react";

import appCss from "../styles.css?url";
import { AppDock, IslandNav } from "@/components/AppDock";
import { TiltLockOverlay } from "@/components/TiltLockOverlay";
import { Toaster } from "@/components/ui/sonner";
import { AccountSwitcher } from "@/components/AccountSwitcher";
import { UserMenu } from "@/components/UserMenu";
import { WelcomeBack } from "@/components/WelcomeBack";
import { IslandToast } from "@/components/IslandToast";
import { SideDocks } from "@/components/SideDocks";
import { ThemePreferencesProvider, useThemePreferences } from "@/lib/theme-preferences";
import { DisplayPrefsApplier } from "@/components/DisplayPrefsApplier";
import { useDisplayPrefs } from "@/lib/display-prefs";
import { AppBackdrop } from "@/components/AppBackdrop";
import { NewsNotifier } from "@/components/NewsNotifier";
import { useAmbientPerf } from "@/hooks/use-ambient-perf";
import { ScrollToTop } from "@/components/ScrollToTop";
import { SuspendedScreen } from "@/components/SuspendedScreen";
import { captureAffiliate } from "@/lib/affiliate";
import { captureAffiliateRef } from "@creem_io/embed";
import { SubscriptionGate } from "@/components/SubscriptionGate";
import { useIsBanned } from "@/hooks/use-is-banned";
import { getSession, onAuthChange, startAuthSync, type Session } from "@/lib/auth";

import { pullFromCloud, clearCloudState } from "@/lib/cloudSync";
import { pullKv, resetKvState, startKvSync } from "@/lib/kvSync";
import { pullDisciplineFromCloud } from "@/lib/discipline";
import { pullGoalsFromCloud } from "@/lib/goals";
import { pullReviewsFromCloud } from "@/lib/reviews";
import { pullAnalysesFromCloud } from "@/lib/analyses";

import { migrateLegacyKeysTo } from "@/lib/storage";
import { isOnboardingPending } from "@/lib/onboardingProfile";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <p className="mt-4 text-sm text-muted-foreground">This page doesn't exist.</p>
        <div className="mt-6">
          <Link to="/" className="btn-3d inline-flex items-center justify-center rounded-full px-5 py-2 text-sm font-semibold">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  // After a new version is published, a tab that was already open asks for code files that no longer exist. Only a full
  // reload fixes that, so do it once by itself instead of showing this screen.
  const staleFiles = /dynamically imported module|importing a module script failed|unable to preload/i.test(String((error as Error | undefined)?.message ?? error));
  // decided once, so the loading screen (not the error screen) is what shows while the fresh page is on its way
  const [reloading] = useState(() => {
    if (!staleFiles || typeof window === "undefined") return false;
    try { return Date.now() - Number(sessionStorage.getItem("ts:chunk-reload") || 0) >= 20_000; } catch { return false; } // don't loop
  });
  useEffect(() => {
    if (!reloading) return;
    try { sessionStorage.setItem("ts:chunk-reload", String(Date.now())); } catch { return; }
    window.location.reload();
  }, [reloading]);
  if (reloading) return <AuthLoadingScreen />;
  return (
    <ConnectionError
      error={error}
      onRetry={() => {
        router.invalidate();
        reset();
      }}
    />
  );
}




/** Pages search engines should read. Their text is in the first HTML the server sends (under the loading screen). */
const PRODUCT_PATHS = ["/trading-journal", "/futures-trading-journal", "/automated-trade-syncing", "/trading-journal-alternatives"];
const SEO_PATHS = new Set(["/", "/terms", "/privacy", "/refunds", ...PRODUCT_PATHS]);
const PUBLIC_PATHS = new Set(["/", "/auth", "/reset-password", "/terms", "/privacy", "/refunds", "/thank-you", ...PRODUCT_PATHS]);

/** Someone's public Links page (/@handle): open to everyone, drawn without any of the app around it. */
const isBioPath = (path: string) => path.startsWith("/@") || path.startsWith("/%40");
const isPublicPath = (path: string) => PUBLIC_PATHS.has(path) || isBioPath(path);

/** Pages a brand-new account may visit before onboarding (paying and reading the legal pages come first). */
const onboardingExempt = (path: string) =>
  path === "/onboarding" || path === "/thank-you" || path === "/reset-password" || path === "/terms" || path === "/privacy" || path === "/refunds" || PRODUCT_PATHS.includes(path) || path.startsWith("/checkout") || isBioPath(path);

let islTimer: number | undefined; // the island's hold-open timer

/** This device has loaded this account before, so its data is already here: show the app at once, refresh behind it. */
const bootedKey = (uid: string) => `ts:booted:${uid}`;
function hasDataHere(uid: string): boolean {
  try { return localStorage.getItem(bootedKey(uid)) === "1"; } catch { return false; }
}

function getPendingCheckoutCycle(): "monthly" | "yearly" | null {
  if (typeof window === "undefined") return null;
  try {
    const pending = sessionStorage.getItem("ts:postAuthCheckout");
    if (pending === "pro_yearly") return "yearly";
    if (pending === "pro_monthly") return "monthly";
  } catch {}
  return null;
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Runs before the first paint: the page already has this device's background colour while the app is still loading.
    scripts: [
      // a signed-in reload is covered until the app is complete (see lib/bootVeil.ts)
      { children: BOOT_SCRIPT },
      {
        children:
          '(function(){try{var p=JSON.parse(localStorage.getItem("ts:theme-prefs:v9")||"null");if(p&&/^#[0-9a-f]{6}$/i.test(p.bgColor)){var r=document.documentElement;r.style.setProperty("--background",p.bgColor);r.style.backgroundColor=p.bgColor}}catch(e){}})();',
      },
      {
        // A visitor with no saved sign-in gets the public pages as the server drew them, with no loading screen on top.
        children:
          '(function(){try{if(!/^\\/(terms|privacy|refunds)?$/.test(location.pathname)||/[#&?](access_token|code)=/.test(location.hash+location.search))return;for(var i=0;i<localStorage.length;i++){if(/^sb-.*-auth-token$/.test(localStorage.key(i)))return}if(!localStorage.getItem("ts-session-v1"))document.documentElement.setAttribute("data-visitor","")}catch(e){}})();',
      },
      {
        // A signed-in visitor (or one coming back from Google) on the home address is on the way into the app: the home
        // page under the loading screen stays hidden, so it does not flash first (see html[data-entering] in styles.css).
        children:
          '(function(){try{if(location.pathname==="/"&&(/[#&?](access_token|code)=/.test(location.hash+location.search)||localStorage.getItem("ts-session-v1")))document.documentElement.setAttribute("data-entering","")}catch(e){}})();',
      },
    ],
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Realm — Trading Journal" },
      { name: "description", content: "Realm is a trading journal and performance analytics app for disciplined traders." },
      { property: "og:title", content: "Realm — Trading Journal" },
      { property: "og:description", content: "Realm is a trading journal and performance analytics app for disciplined traders." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://tradesentinel.co/og-image.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://tradesentinel.co/og-image.png" },
      { name: "theme-color", content: "#000000" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", sizes: "64x64", href: "/trade-sentinel-shield-v3.png?v=8" },
      { rel: "shortcut icon", type: "image/png", href: "/trade-sentinel-shield-v3.png?v=8" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/trade-sentinel-touch-v3.png?v=8" },

      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      // Each family is its own request so one bad URL can never break the others.
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Inter:opsz,wght@14..32,400..800&family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Shantell+Sans:wght@400;600&display=swap" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&display=swap" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Sora:wght@500;600;700&display=swap" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&display=swap" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500..700&display=swap" },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: lazy(async () => ({ default: ErrorComponent })),
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head><HeadContent /></head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const sessionUserId = session?.userId ?? null;
  // Sign-in loads several things (trades, accounts, goals, rules, synced settings). The loading screen stays up until
  // they have arrived (at most a few seconds), so the app appears once, complete, instead of building itself in pieces.
  const [bootedFor, setBootedFor] = useState<string | null>(null);
  const bootRef = useRef<string | null>(null);

  // Settings and small work data mirrored to the account (see kvSync.ts). When newer values arrive from another device
  // the page is rebuilt once so every screen reads them, unless the user is typing at that moment.
  const [kvVer, setKvVer] = useState(0);
  const bumpKv = useCallback(() => {
    // never rebuild the page while the greeting is playing (it lives inside the page and would be cut off mid-sentence)
    if (document.documentElement.dataset.greeting) {
      window.setTimeout(bumpKv, 1500);
      return;
    }
    const a = document.activeElement as HTMLElement | null;
    const typing = !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
    if (!typing) setKvVer((v) => v + 1);
  }, []);
  useEffect(() => startKvSync(bumpKv), [bumpKv]);
  // not signed in after all (expired session, cancelled Google sign-in): the home page shows again
  useEffect(() => { if (ready && !sessionUserId) document.documentElement.removeAttribute("data-entering"); }, [ready, sessionUserId]);
  useEffect(() => { if (sessionUserId) document.documentElement.removeAttribute("data-visitor"); }, [sessionUserId]);
  // the second one keeps Creem's own referral token: the payment form inside our page gets no cookie
  useEffect(() => { captureAffiliate(); captureAffiliateRef(); }, []);
  useEffect(() => runBootVeil(), []);

  useAmbientPerf();

  // Register the service worker that makes the site installable as an app.
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  useEffect(() => {
    // Only mark ready after Supabase's initial getSession() resolves, so we
    // never paint the landing page before the auth state is known.
    const stop = startAuthSync(() => {
      setSession(getSession());
      setReady(true);
    });
    // Seed cached session immediately for the redirect check, but do NOT mark
    // ready yet — we still wait for Supabase to confirm.
    const cached = getSession();
    setSession(cached);
    // A cached session means we can show the app right away; Supabase confirms it in the background
    // (and the auth listener below still signs us out if it turns out to be expired).
    if (cached) setReady(true);
    const off = onAuthChange(() => setSession(getSession()));
    return () => { off(); stop(); };
  }, []);

  // Pull cloud data (accounts + trades) into local cache whenever the signed-in
  // user changes. Local writes push back to Supabase via saveAccounts/saveTrades.
  useEffect(() => {
    if (!ready) return;
    if (session) {
      // Claim any goals created under the old unscoped browser key before the
      // cloud pull, then hydrate every persistent data source together.
      migrateLegacyKeysTo(session.userId, ["ts-goals-v1"]);
      const uid = session.userId;
      const warm = hasDataHere(uid);
      if (warm) bootRef.current = uid; // on screen already: anything newer that arrives is applied to it
      const pulls = Promise.allSettled([
        pullFromCloud(uid),
        pullGoalsFromCloud(),
        pullDisciplineFromCloud(),
        pullKv().then((keys) => {
          // before the app is on screen nothing needs rebuilding; only later arrivals do
          if (keys.length && bootRef.current === uid) bumpKv();
        }),
      ]);
      const cap = new Promise<void>((r) => window.setTimeout(r, 2500));
      void Promise.race([pulls, cap]).then(() => {
        bootRef.current = uid;
        setBootedFor(uid);
      });
      void pulls.then(() => { try { localStorage.setItem(bootedKey(uid), "1"); } catch { /* storage blocked */ } });


    } else {
      clearCloudState();
      resetKvState();
    }
  }, [session?.userId, ready, bumpKv]);

  // Keep this browser in step with the others: when the tab comes back to the foreground, refresh the data that
  // only used to load at sign-in (goals, discipline rules and reviews, period reviews, analyses). Trades, accounts,
  // theme and settings already refresh themselves.
  useEffect(() => {
    if (!ready || !sessionUserId) return;
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 30_000) return;
      last = Date.now();
      void pullGoalsFromCloud().catch(() => {});
      void pullDisciplineFromCloud().catch(() => {});
      void pullReviewsFromCloud().catch(() => {});
      void pullAnalysesFromCloud().catch(() => {});
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [sessionUserId, ready]);

  // Signing in from the sign-in page: that page stays on screen until the account's data and look have arrived, then the
  // app replaces it in one step. (A loading screen in between read as a flash: sign-in art, blank white, app.)
  const drawnPath = useRouterState({ select: (s) => s.matches[s.matches.length - 1]?.pathname ?? s.location.pathname });
  const [fromSignInPage, setFromSignInPage] = useState(false);
  const [lookReady, setLookReady] = useState(true);
  useEffect(() => {
    if (!ready) return;
    if (!sessionUserId) setFromSignInPage(drawnPath === "/auth");
    else if (drawnPath !== "/auth") setFromSignInPage(false);
  }, [ready, sessionUserId, drawnPath]);
  const signingIn = fromSignInPage && !!sessionUserId;
  const preparing = signingIn && ((bootedFor !== sessionUserId && !hasDataHere(sessionUserId!)) || !lookReady);
  const router = useRouter();
  useEffect(() => {
    // fetch the first page's code while the data is loading, so the switch is immediate
    if (signingIn) void router.loadRouteChunk(router.routesById["/dashboard"]);
  }, [signingIn, router]);

  useEffect(() => {
    if (!ready || preparing) return;
    const isPublic = isPublicPath(pathname);
    if (!sessionUserId && !isPublic) {
      navigate({ to: "/auth", replace: true });
      return;
    }
    if (sessionUserId && pathname === "/auth") {
      const pendingCycle = getPendingCheckoutCycle();
      if (pendingCycle) {
        navigate({ to: "/checkout/$cycle", params: { cycle: pendingCycle }, replace: true });
        window.setTimeout(() => { try { sessionStorage.removeItem("ts:postAuthCheckout"); } catch {} }, 1000);
        return;
      }
      navigate({ to: isOnboardingPending(session) ? "/onboarding" : "/dashboard", replace: true });
      return;
    }
    if (sessionUserId && isOnboardingPending(session) && !onboardingExempt(pathname)) {
      navigate({ to: "/onboarding", replace: true });
      return;
    }
    if (sessionUserId && pathname === "/") {
      navigate({ to: "/dashboard", replace: true });
    }
  }, [sessionUserId, session, pathname, ready, preparing, navigate]);


  const bare = !session || pathname === "/" || pathname === "/thank-you" || pathname === "/onboarding" || PRODUCT_PATHS.includes(pathname) || isBioPath(pathname);

  // Hold the paint until auth resolves, and while a signed-in user is being
  // redirected off a public route. Prevents the landing page from flashing
  // before the redirect to /dashboard kicks in.
  // Signed out on a private page (signed out in another tab, session expired): cover until the sign-in page is really on
  // screen, so the private page is never drawn without its session.
  const shownPathname = useRouterState({ select: (s) => s.resolvedLocation?.pathname ?? s.location.pathname });
  const leavingPrivate = ready && !session && (!isPublicPath(pathname) || !isPublicPath(shownPathname));
  const redirecting = leavingPrivate || (ready && !!sessionUserId && (pathname === "/" || pathname === "/auth" || (isOnboardingPending(session) && !onboardingExempt(pathname))));
  // only the very first load on a device waits (there is nothing to show yet)
  const needsData = !!sessionUserId && bootedFor !== sessionUserId && !hasDataHere(sessionUserId);
  const booting = ready && needsData;
  const showLoader = !ready || redirecting || booting;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemePreferencesProvider userId={sessionUserId}>
        <ScrollToTop />
        {/* Mounted at the root (not inside the signed-in shell) so fonts and card styles are in place before the first screen. */}
        <DisplayPrefsApplier />
        <RootBody
          baseLoader={showLoader} bare={bare} session={session} pathname={pathname} kvVer={kvVer}
          holdSignIn={signingIn && (preparing || drawnPath === "/auth")} onLookReady={setLookReady}
        />
      </ThemePreferencesProvider>
    </QueryClientProvider>
  );
}

/** Keeps the loading screen up until this account's colours, fonts and card styles are applied, so the app never recolours itself after it appears. */
function RootBody({ baseLoader, bare: barePage, session, pathname, kvVer, holdSignIn, onLookReady }: { baseLoader: boolean; bare: boolean; session: Session | null; pathname: string; kvVer: number; holdSignIn: boolean; onLookReady: (ready: boolean) => void }) {
  const { cloudReady } = useThemePreferences();
  useEffect(() => onLookReady(cloudReady), [cloudReady, onLookReady]);
  // while signing in, the sign-in page stays exactly as it is: no loading screen, no app shell around it yet
  const showLoader = !holdSignIn && (baseLoader || !cloudReady);
  const bare = holdSignIn || barePage;
  // A public Links page has its own look and needs nothing from the viewer's account: no loading screen, and it is in the
  // server's HTML, so it is never rebuilt once the viewer's own session resolves.
  if (isBioPath(pathname)) return <Outlet />;
  return (
    <>
        <Fragment key={kvVer}>
        {/* On the public pages the real content is in the page from the first byte (search engines read it) and the loading
            screen simply covers it; the same element stays in place when the cover lifts, so nothing is rebuilt. */}
        {(showLoader && SEO_PATHS.has(pathname)) || (!showLoader && bare) ? (
          <div className="min-h-screen w-full bg-background text-foreground">
            <Outlet />
            {!showLoader && <Toaster />}
          </div>
        ) : null}
        {showLoader ? <AuthLoadingScreen /> : !bare ? <AuthedShell session={session!} pathname={pathname} /> : null}
        </Fragment>
    </>
  );
}


function AuthLoadingScreen() {
  return (
    <BlurBackdrop className="boot-cover late-in fixed inset-0 z-[9999]">
      <BrandLoader />
    </BlurBackdrop>
  );
}

const APP_PAGES = ["/dashboard", "/log", "/calendar", "/news", "/discipline", "/reviews", "/board", "/galaxy", "/pulse", "/links", "/settings", "/trade/$id"];

/**
 * Fetches the other pages' code one at a time once the app has settled. A page change then has nothing to wait for, and
 * an open tab already holds what it needs if a new version is published.
 */
function usePreloadPages() {
  const router = useRouter();
  useEffect(() => {
    const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (net?.saveData || /2g/.test(net?.effectiveType ?? "")) return;
    let i = 0, timer = 0, stopped = false;
    let off = () => {};
    const next = () => {
      if (stopped || i >= APP_PAGES.length) return;
      const route = (router.routesById as unknown as Record<string, Parameters<typeof router.loadRouteChunk>[0] | undefined>)[APP_PAGES[i++]];
      Promise.resolve(route && router.loadRouteChunk(route))
        .catch(() => {}) // it is asked for again when the page is opened
        .finally(() => { timer = window.setTimeout(next, 200); });
    };
    off = whenBooted(() => { timer = window.setTimeout(next, 2500); });
    return () => { stopped = true; off(); window.clearTimeout(timer); };
  }, [router]);
}

const AuthedShell = memo(function AuthedShell({ session, pathname }: { session: Session; pathname: string }) {
  // Workspace pages give the top bar's space back: it tucks away and slides down when the pointer reaches the top edge.
  const autoHideIsland = pathname.startsWith("/reviews");
  const ban = useIsBanned();
  const atmoRef = useRef<HTMLDivElement>(null);
  const mouseRaf = useRef(0);
  const isRouting = useRouterState({
    select: (s) => s.isLoading || s.status === "pending",
  });
  // A page change never blanks the screen: the current page stays until the next is ready, and if that takes a moment a
  // thin bar at the top says it is on the way.
  const [slowRoute, setSlowRoute] = useState(false);
  useEffect(() => {
    if (!isRouting) { setSlowRoute(false); return; }
    const t = window.setTimeout(() => setSlowRoute(true), 150);
    return () => window.clearTimeout(t);
  }, [isRouting]);
  usePreloadPages();
  // the page that is really on screen (the address changes the moment you click, the page a moment later)
  const shownPath = useRouterState({ select: (s) => s.resolvedLocation?.pathname ?? s.location.pathname });

  // The payment page takes the whole screen: the top bar draws in to the mark and rises away, and on leaving it drops
  // back and opens out. Messages go to the corner meanwhile (and stay readable for a moment after leaving).
  const onCheckout = shownPath.startsWith("/checkout");
  const [cornerToasts, setCornerToasts] = useState(false);
  useEffect(() => {
    if (!onCheckout) {
      const t = window.setTimeout(() => setCornerToasts(false), 7000);
      return () => window.clearTimeout(t);
    }
    setCornerToasts(true);
    let bringBack = () => {};
    let wait = 0;
    // a beat after the page is up, so the movement is seen rather than lost behind the loading cover
    const off = whenBooted(() => { wait = window.setTimeout(() => { bringBack = tuckIsland(1.35); }, 280); });
    return () => { off(); window.clearTimeout(wait); bringBack(); };
  }, [onCheckout]);

  // the side docks belong to the dashboard alone; arriving there mounts them, so they make their entrance each time
  const { prefs: layout } = useDisplayPrefs();
  const sideDocks = layout.sideDocks && shownPath.startsWith("/dashboard");

  // Render the suspension overlay as soon as we know the user is banned.
  // We still mount Toaster so the sign-out button can surface errors.
  if (ban.ready && ban.banned) {
    return (
      <>
        <SuspendedScreen email={session.email} reason={ban.reason} />
        <Toaster />
      </>
    );
  }

  return (
    <>
      <AppBackdrop />
      <div
        className="app-shell relative flex min-h-screen w-full overflow-x-clip bg-background text-foreground"
        onMouseMove={(e) => {
          // the glow follows the pointer on its own small layer only (setting it on the shell restyled the whole page on every move → laggy scrolling)
          const x = e.clientX, y = e.clientY;
          if (mouseRaf.current) return;
          mouseRaf.current = requestAnimationFrame(() => {
            mouseRaf.current = 0;
            const t = atmoRef.current;
            if (!t) return;
            t.style.setProperty("--mouse-x", `${(x / window.innerWidth) * 100}%`);
            t.style.setProperty("--mouse-y", `${(y / window.innerHeight) * 100}%`);
          });
        }}
      >
        {/* Global ambient atmosphere: grid + moving accent aura, behind everything */}
        <div className="app-atmosphere" aria-hidden ref={atmoRef}>
          <div
            className="app-atmosphere-blob"
            style={{
              left: "50%", top: "-8.75rem", height: "32.5rem", width: "56.25rem", transform: "translateX(-50%)",
              background: "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),0.18), rgba(var(--theme-ui-rgb),0.04) 55%, transparent 75%)",
            }}
          />
          <div
            className="app-atmosphere-blob"
            style={{
              right: "-10rem", top: "17.5rem", height: "26.25rem", width: "32.5rem", animationDelay: "-4s",
              background: "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),0.10), transparent 70%)",
            }}
          />
          <div
            className="app-atmosphere-blob"
            style={{
              left: "-8.75rem", top: "47.5rem", height: "23.75rem", width: "32.5rem", animationDelay: "-8s",
              background: "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),0.09), transparent 70%)",
            }}
          />
        </div>

        <div className={`relative z-10 flex min-w-0 flex-1 flex-col overflow-x-clip ${sideDocks ? "sd-room" : ""}`}>
          <SubscriptionGate />
          {/* the island is fixed to the viewport (not sticky): menus lock the body's scroll, which would break sticky and throw the island to the top of the page */}
          <div className={onCheckout ? "h-0 shrink-0" : `h-14 shrink-0 min-[1100px]:h-[4.5rem] ${autoHideIsland ? "isl-spacer-hide" : ""}`} data-isl-spacer aria-hidden />
          {autoHideIsland && <div className="isl-hot" aria-hidden />}
          {sideDocks && <SideDocks />}
          {cornerToasts && <Toaster />}
          <header inert={onCheckout} className={`pointer-events-none fixed inset-x-0 top-0 z-30 flex h-14 min-[1100px]:h-[4.5rem] items-start justify-center px-3 pt-2 ${autoHideIsland ? "isl-hide" : ""}`}>
            <div
              className="isl pointer-events-auto"
              // Hovering opens the bar fully (data-open); after the pointer leaves it stays open for 2 s, then folds.
              // Choosing a page ends that session: the bar folds the moment the pointer leaves.
              onClickCapture={(e) => {
                if ((e.target as HTMLElement).closest?.("a.isl-nav-item")) e.currentTarget.dataset.fast = "1";
              }}
              onPointerEnter={(e) => {
                window.clearTimeout(islTimer);
                delete e.currentTarget.dataset.fast;
                e.currentTarget.dataset.open = "1";
              }}
              onPointerLeave={(e) => {
                const el = e.currentTarget;
                window.clearTimeout(islTimer);
                if (el.dataset.fast) delete el.dataset.open;
                else islTimer = window.setTimeout(() => delete el.dataset.open, 2000);
              }}
            >
              <div className="isl-row">
                <div className="isl-brand">
                  <LogoMark className="h-[1.875rem] w-[1.875rem] text-foreground" />
                  <span className="isl-x isl-x-word"><span className="isl-x-in isl-word">Realm</span></span>
                </div>
                <i className="isl-div" aria-hidden />
                <IslandNav />
                <i className="isl-div isl-div-r" aria-hidden />
                <AccountSwitcher />
                <UserMenu session={session} />
              </div>
              <WelcomeBack session={session} />
              <IslandToast />
            </div>
          </header>
          <main className={`min-w-0 flex-1 ${pathname.startsWith("/board") ? "" : pathname.startsWith("/reviews") ? "pb-0 [@media(hover:none)]:pb-28" : "pb-6 [@media(hover:none)]:pb-28"}`} data-route-scroll-container>
            {isRouting && slowRoute && <div className="route-progress" aria-hidden />}
            <div key={shownPath} className="route-transition">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      <AppDock />
      <NewsNotifier />
      <TiltLockOverlay />
      <WelcomeFlow session={session} />
    </>
  );
});


