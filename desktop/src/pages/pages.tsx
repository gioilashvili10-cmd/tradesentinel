import { useState, type ReactNode } from "react";
import { openEssenceWeb, setSettings, setSyncPaused, type AppStatus, type Settings } from "../native";

const UNAVAILABLE = "Unavailable";

/** The providers the connector layer is designed for. None of them is implemented yet, and each line says what it will need. */
const PROVIDERS = [
  { name: "Tradovate", need: "Standard API access is limited by account type. Prop-firm and evaluation accounts need an approved partner route." },
  { name: "Rithmic", need: "Needs the Rithmic developer agreement, credentials and conformance approval." },
  { name: "NinjaTrader", need: "Needs a NinjaTrader 8 AddOn that passes executions to Essence Desktop on this computer." },
  { name: "TradeSea", need: "Works through Rithmic when the account is Rithmic-backed." },
];

function Tile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "ok" | "warn" | "muted" }) {
  return (
    <div className="tile">
      <span className="k">{label}</span>
      <b className={tone ?? ""}>{value}</b>
      {note && <em>{note}</em>}
    </div>
  );
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      <p>{children}</p>
    </div>
  );
}

export function Overview({ status }: { status: AppStatus }) {
  return (
    <div className="grid">
      <Tile label="Essence account" value={status.signedIn ? "Connected" : "Not connected"} note="Sign-in from the desktop app ships in the next phase" tone="muted" />
      <Tile label="Background engine" value={status.engine === "paused" ? "Paused" : "Idle"} note={status.engine === "paused" ? "Synchronization is paused" : "No provider is connected yet"} tone={status.engine === "paused" ? "warn" : "muted"} />
      <Tile label="Provider connections" value={`0 of ${PROVIDERS.length}`} note="No connector is implemented yet" />
      <Tile label="Connected accounts" value="0" />
      <Tile label="Last synchronization" value="Never" />
      <Tile label="Pending jobs" value={UNAVAILABLE} note="The local queue is not built yet" tone="muted" />
      <Tile label="Failed jobs" value={UNAVAILABLE} note="The local queue is not built yet" tone="muted" />
      <Tile label="Version" value={status.version} />
      <Tile label="Updates" value={UNAVAILABLE} note="The updater is not configured yet" tone="muted" />
    </div>
  );
}

export function Connections() {
  return (
    <div className="list">
      {PROVIDERS.map((p) => (
        <div className="row" key={p.name}>
          <div className="grow">
            <b>{p.name}</b>
            <p>{p.need}</p>
          </div>
          <span className="meta">0 accounts · never synced</span>
          <span className="tag">Not implemented</span>
        </div>
      ))}
    </div>
  );
}

export function Accounts() {
  return <Empty title="No accounts yet">Accounts appear here once a provider is connected. Nothing is connected in this version.</Empty>;
}

export function SyncActivity() {
  return <Empty title="No synchronization activity">Sync events (executions received, trades reconstructed, uploads, retries) are listed here once the engine runs a connector.</Empty>;
}

export function Notifications() {
  return <Empty title="No notifications">Desktop notifications for sync results, lost connections and updates will be configured here when those events exist.</Empty>;
}

function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <div className="row">
      <div className="grow">
        <b>{label}</b>
        {hint && <p>{hint}</p>}
      </div>
      <button role="switch" aria-checked={on} disabled={disabled} className={on ? "sw on" : "sw"} onClick={() => onChange(!on)}>
        <i />
      </button>
    </div>
  );
}

export function SettingsPage({ status, onStatus }: { status: AppStatus; onStatus: (s: AppStatus) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (patch: Partial<Settings>) => {
    setBusy(true);
    setError(null);
    try {
      onStatus(await setSettings({ ...status.settings, ...patch }));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const s = status.settings;
  return (
    <div className="stack">
      {error && <div className="err">{error}</div>}
      <div className="list">
        <Switch on={s.launchAtStartup} disabled={busy} label="Launch when Windows starts" hint="Adds Essence Desktop to your Windows startup apps. It starts in the tray." onChange={(v) => change({ launchAtStartup: v })} />
        <Switch on={s.startMinimized} disabled={busy} label="Start minimized" hint="When you open the app yourself, keep the window hidden in the tray." onChange={(v) => change({ startMinimized: v })} />
        <Switch on={s.closeToTray} disabled={busy} label="Close to system tray" hint="Closing the window hides it; the app keeps running. Use Exit in the tray menu to quit." onChange={(v) => change({ closeToTray: v })} />
        <Switch on={status.engine === "paused"} disabled={busy} label="Pause synchronization" hint="Stops the engine from running connectors. Also available from the tray menu." onChange={async (v) => onStatus(await setSyncPaused(v))} />
      </div>
      <div>
        <button className="btn" onClick={() => openEssenceWeb().catch((e) => setError(String(e)))}>Open Essence Web</button>
      </div>
    </div>
  );
}

export function Diagnostics({ status }: { status: AppStatus }) {
  const rows: Array<[string, string]> = [
    ["Application version", status.version],
    ["Operating system", `${status.os} (${status.arch})`],
    ["Background engine", status.engine === "paused" ? "Paused" : "Idle (no connector running)"],
    ["Windows startup entry", status.autostartEnabled ? "Registered" : "Not registered"],
    ["Settings file", status.settingsFileExists ? status.settingsPath : `${status.settingsPath} (not written yet, defaults in use)`],
    ["Backend connectivity", "Not checked (no sign-in yet)"],
    ["Local database", UNAVAILABLE + " (the queue is not built yet)"],
    ["Update channel", UNAVAILABLE + " (the updater is not configured yet)"],
  ];
  return (
    <div className="list">
      {rows.map(([k, v]) => (
        <div className="row" key={k}>
          <span className="k grow">{k}</span>
          <span className="val">{v}</span>
        </div>
      ))}
    </div>
  );
}
