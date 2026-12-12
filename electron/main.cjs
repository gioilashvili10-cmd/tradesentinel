// Electron main process for Trade Sentinel Desktop.
// The app is a server-rendered TanStack Start app (server functions + auth),
// so the desktop shell loads the deployed site instead of static files.
const { app, BrowserWindow, shell, Menu } = require("electron");
const path = require("path");
const { classifyNavigation, classifyWindowOpen } = require("./navigation-policy.cjs");

const APP_URL = process.env.TS_DESKTOP_URL || "https://tradesentinel.co";
const isDev = !app.isPackaged;
const DEV_URL = process.env.TS_DEV_URL || "http://localhost:8080";

let mainWindow = null;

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

  mainWindow.webContents.on("will-navigate", (event, url) => {
    const decision = classifyNavigation(url);
    if (decision.action === "deny") event.preventDefault();
    if (decision.action === "external") {
      event.preventDefault();
      void shell.openExternal(decision.url).catch(() => {});
    }
  });

  // Open external links (Paddle, docs, socials) in the system browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const decision = classifyWindowOpen(url, isDev ? DEV_URL : APP_URL);
    if (decision.action === "external") {
      void shell.openExternal(decision.url).catch(() => {});
      return { action: "deny" };
    }
    return { action: decision.action };
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }]));
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
