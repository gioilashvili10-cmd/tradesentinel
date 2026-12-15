import { useCallback, useEffect, useState } from "react";
import { getAppStatus, hasNative, onEngineChanged, type AppStatus } from "./native";
import { LOGO_PATH } from "./logo";
import { Overview, Connections, Accounts, SyncActivity, Notifications, SettingsPage, Diagnostics } from "./pages/pages";

const NAV = [
  { id: "overview", label: "Overview", icon: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { id: "connections", label: "Connections", icon: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" },
  { id: "accounts", label: "Accounts", icon: "M4 7h16M4 12h16M4 17h10" },
  { id: "sync", label: "Sync Activity", icon: "M21 12a9 9 0 1 1-3-6.7M21 4v5h-5" },
  { id: "notifications", label: "Notifications", icon: "M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" },
  { id: "settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-2-3-2 .6a7 7 0 0 0-1.6-.9L15 6h-4l-.4 1.7a7 7 0 0 0-1.6.9L7 8 5 11l2 1a7 7 0 0 0 0 1.8L5 15l2 3 2-.6a7 7 0 0 0 1.6.9L11 20h4l.4-1.7a7 7 0 0 0 1.6-.9l2 .6 2-3-2-1c.1-.6.1-1.2 0-1.8z" },
  { id: "diagnostics", label: "Diagnostics", icon: "M3 12h4l3-8 4 16 3-8h4" },
] as const;
type PageId = (typeof NAV)[number]["id"];

export function App() {
  const [page, setPage] = useState<PageId>("overview");
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const native = hasNative();

  const refresh = useCallback(() => {
    getAppStatus().then(setStatus).catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    if (!native) return;
    refresh();
    let off: (() => void) | undefined;
    onEngineChanged(refresh).then((u) => (off = u)).catch(() => {});
    return () => off?.();
  }, [native, refresh]);

  const engine = status?.engine;
  const pill = !status ? { text: "Starting", tone: "muted" } : engine === "paused" ? { text: "Sync paused", tone: "warn" } : status.signedIn ? { text: "Connected", tone: "ok" } : { text: "Not connected", tone: "muted" };

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <svg viewBox="0 0 100 100" width="22" height="22" aria-hidden><path d={LOGO_PATH} fill="currentColor" fillRule="evenodd" /></svg>
          <div>
            <b>Essence</b>
            <span>Desktop</span>
          </div>
        </div>
        <nav>
          {NAV.map((n) => (
            <button key={n.id} className={page === n.id ? "nav on" : "nav"} onClick={() => setPage(n.id)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={n.icon} /></svg>
              {n.label}
            </button>
          ))}
        </nav>
        <div className="ver">{status ? `Version ${status.version}` : ""}</div>
      </aside>
      <main className="main">
        <header className="top">
          <h1>{NAV.find((n) => n.id === page)?.label}</h1>
          <span className={`pill ${pill.tone}`}><i />{pill.text}</span>
        </header>
        <div className="body">
          {!native ? (
            <div className="empty"><b>Open this inside Essence Desktop</b><p>The native core is not available in a plain browser tab, so there is no real status to show.</p></div>
          ) : error ? (
            <div className="empty"><b>The native core did not answer</b><p>{error}</p></div>
          ) : !status ? (
            <div className="empty"><p>Loading…</p></div>
          ) : (
            <>
              {page === "overview" && <Overview status={status} />}
              {page === "connections" && <Connections />}
              {page === "accounts" && <Accounts />}
              {page === "sync" && <SyncActivity />}
              {page === "notifications" && <Notifications />}
              {page === "settings" && <SettingsPage status={status} onStatus={setStatus} />}
              {page === "diagnostics" && <Diagnostics status={status} />}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
