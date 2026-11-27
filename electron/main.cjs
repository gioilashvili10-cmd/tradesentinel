// Electron main process for Trade Sentinel Desktop.
// The app is a server-rendered TanStack Start app (server functions + auth),
// so the desktop shell loads the deployed site instead of static files.
const { app, BrowserWindow, shell, Menu } = require("electron");
const path = require("path");
const { getPostHogLogger, shutdownPostHogLogs } = require("./posthog-logs");

const posthogLogger = getPostHogLogger();

const APP_URL = process.env.TS_DESKTOP_URL || "https://tradesentinel.co";
const isDev = !app.isPackaged;
const DEV_URL = process.env.TS_DEV_URL || "http://localhost:8080";

let mainWindow = null;
let posthogLogsShutdown = false;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: "#000000",
    title: "Trade Sentinel",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "public", "app-icon-512.png"),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(isDev ? DEV_URL : APP_URL);
  mainWindow.webContents.once("did-finish-load", () => {
    posthogLogger?.emit({
      severityText: "INFO",
      body: "desktop_renderer_loaded",
      attributes: { environment: isDev ? "development" : "production" },
    });
  });
  mainWindow.webContents.once("did-fail-load", () => {
    posthogLogger?.emit({
      severityText: "ERROR",
      body: "desktop_renderer_load_failed",
    });
  });

  // Open external links (Paddle, docs, socials) in the system browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url);
      const current = new URL(isDev ? DEV_URL : APP_URL);
      if (target.host !== current.host) {
        shell.openExternal(url);
        return { action: "deny" };
      }
    } catch {
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }]));
  posthogLogger?.emit({
    severityText: "INFO",
    body: "desktop_app_ready",
    attributes: { environment: isDev ? "development" : "production" },
  });
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", (event) => {
  if (posthogLogsShutdown) return;
  event.preventDefault();
  posthogLogsShutdown = true;
  void Promise.resolve(shutdownPostHogLogs()).finally(() => app.quit());
});
