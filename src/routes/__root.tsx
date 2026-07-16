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
import { useEffect, useState } from "react";

import appCss from "../styles.css?url";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { TiltLockOverlay } from "@/components/TiltLockOverlay";
import { Toaster } from "@/components/ui/sonner";
import { AccountSwitcher } from "@/components/AccountSwitcher";
import { UserMenu } from "@/components/UserMenu";
import { SuspendedScreen } from "@/components/SuspendedScreen";
import { useIsBanned } from "@/hooks/use-is-banned";
import { getSession, onAuthChange, startAuthSync, type Session } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { pullFromCloud, clearCloudState } from "@/lib/cloudSync";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <p className="mt-4 text-sm text-muted-foreground">This page doesn't exist.</p>
        <div className="mt-6">
          <Link to="/" className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">This page didn't load</h1>
        <p className="mt-2 text-sm text-muted-foreground">Try refreshing.</p>
        <button
          onClick={() => { router.invalidate(); reset(); }}
          className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Try again
        </button>
      </div>
    </div>
  );
}

const FAVICON =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='%230a0a0c'/><path d='M16 6 L26 11 V18 C26 23 21 27 16 28 C11 27 6 23 6 18 V11 Z' fill='none' stroke='%2300ff66' stroke-width='2.4' stroke-linejoin='round'/><path d='M11 16 L15 20 L22 13' fill='none' stroke='%2300ff66' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'/></svg>`,
  );

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Trade Sentinel — Trading Journal" },
      { name: "description", content: "Premium trading journal for disciplined traders." },
      { property: "og:title", content: "Trade Sentinel — Trading Journal" },
      { property: "og:description", content: "Premium trading journal for disciplined traders." },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: FAVICON },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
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

  useEffect(() => {
    const stop = startAuthSync();
    setSession(getSession());
    setReady(true);
    const off = onAuthChange(() => setSession(getSession()));
    return () => { off(); stop(); };
  }, []);

  // Pull cloud data (accounts + trades) into local cache whenever the signed-in
  // user changes. Local writes push back to Supabase via saveAccounts/saveTrades.
  useEffect(() => {
    if (!ready) return;
    if (session) {
      void pullFromCloud(session.userId);
    } else {
      clearCloudState();
    }
  }, [session?.userId, ready]);

  // Routes that anyone can access without a session (auth flows).
  const PUBLIC_PATHS = ["/auth", "/reset-password"];
  const [needsUsername, setNeedsUsername] = useState<boolean | null>(null);

  useEffect(() => {
    if (!ready) return;
    const isPublic = PUBLIC_PATHS.includes(pathname);
    if (!session && !isPublic) navigate({ to: "/auth" });
    // Never bounce a user off the reset-password screen — Supabase fires
    // SIGNED_IN as soon as it parses the recovery token from the URL hash,
    // and we want them to stay on the form to set their new password.
    if (session && pathname === "/auth") navigate({ to: "/" });
  }, [session, pathname, ready, navigate]);

  // Check whether the signed-in user has chosen a username yet.
  useEffect(() => {
    if (!ready || !session) { setNeedsUsername(null); return; }
    let cancelled = false;
    supabase
      .from("profiles")
      .select("username")
      .eq("id", session.userId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        setNeedsUsername(!data?.username);
      });
    return () => { cancelled = true; };
  }, [session, ready]);

  useEffect(() => {
    if (!session || needsUsername !== true) return;
    if (pathname === "/choose-username" || pathname === "/reset-password") return;
    navigate({ to: "/choose-username" });
  }, [session, needsUsername, pathname, navigate]);

  const bare = !session || pathname === "/choose-username";

  return (
    <QueryClientProvider client={queryClient}>
      {bare ? (
        <div className="min-h-screen w-full bg-background text-foreground">
          <Outlet />
          <Toaster />
        </div>
      ) : (
        <AuthedShell session={session} pathname={pathname} />
      )}
    </QueryClientProvider>
  );
}

function AuthedShell({ session, pathname }: { session: Session; pathname: string }) {
  const ban = useIsBanned();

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
    <SidebarProvider>
      <div className="flex min-h-screen w-full overflow-x-hidden bg-background text-foreground">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border/60 bg-background/80 px-3 backdrop-blur">
            <SidebarTrigger className="text-foreground/70 hover:text-foreground" />
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Trade Sentinel
            </div>
            <div className="ml-auto flex items-center gap-2">
              <AccountSwitcher />
              <UserMenu session={session} />
            </div>
          </header>
          <main className="min-w-0 flex-1">
            <div key={pathname} className="animate-page-in">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      <TiltLockOverlay />
      <Toaster />
    </SidebarProvider>
  );
}
