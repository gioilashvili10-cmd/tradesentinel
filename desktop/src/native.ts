import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export interface Settings {
  launchAtStartup: boolean;
  startMinimized: boolean;
  closeToTray: boolean;
}

export interface AppStatus {
  version: string;
  os: string;
  arch: string;
  engine: "idle" | "paused";
  signedIn: boolean;
  settings: Settings;
  autostartEnabled: boolean;
  settingsPath: string;
  settingsFileExists: boolean;
}

/** True only inside the Tauri window; in a plain browser (vite dev) there is no native core to talk to. */
export const hasNative = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const getAppStatus = () => invoke<AppStatus>("get_app_status");
export const setSettings = (settings: Settings) => invoke<AppStatus>("set_settings", { settings });
export const setSyncPaused = (paused: boolean) => invoke<AppStatus>("set_sync_paused", { paused });
export const openEssenceWeb = () => invoke<void>("open_essence_web");
export const onEngineChanged = (cb: () => void): Promise<UnlistenFn> => listen("engine-changed", cb);
