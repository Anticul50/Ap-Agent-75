// AP Agent pentru Windows (Electron): aceeași interfață ca pe web și pe telefon.
// - tavă de sistem: închiderea ferestrei o ascunde, ascultarea „Agent…” continuă (dacă e pornită în aplicație);
// - scurtătură globală Ctrl+Shift+Space: „Vorbește”;
// - pornire odată cu Windows (opțional);
// - pagina are acces doar la microfon, doar pe adresa aplicației; linkurile externe se deschid în browser.
const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, shell, session, nativeImage } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const SETTINGS_FILE = () => path.join(app.getPath("userData"), "settings.json");
const HOTKEY = "CommandOrControl+Shift+Space";

let win = null;
let tray = null;
let quitting = false;
let settings = { serverUrl: process.env.AP_AGENT_URL || "", backgroundMode: true };

function loadSettings() {
  try {
    settings = { ...settings, ...JSON.parse(fs.readFileSync(SETTINGS_FILE(), "utf8")) };
  } catch {
    /* prima pornire */
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(SETTINGS_FILE()), { recursive: true });
    fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(settings, null, 2));
  } catch {
    /* ignorăm */
  }
}

function originOf(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.origin : "";
  } catch {
    return "";
  }
}

function send(detail) {
  if (win && !win.isDestroyed()) win.webContents.send("ap:event", detail);
}

function showSetup(error) {
  const q = new URLSearchParams({ current: settings.serverUrl || "", error: error || "" });
  win.loadFile(path.join(__dirname, "setup.html"), { search: q.toString() });
}

function openApp() {
  const origin = originOf(settings.serverUrl);
  if (!origin) return showSetup();
  win.loadURL(settings.serverUrl);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 380,
    backgroundColor: "#0b0818",
    title: "AP Agent",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // ascultarea continuă când fereastra e ascunsă
    },
  });

  // Navigare: doar adresa aplicației și ecranul de configurare; restul în browserul implicit.
  win.webContents.on("will-navigate", (e, url) => {
    if (url.startsWith("ap-setup://save")) {
      e.preventDefault();
      const target = new URL(url).searchParams.get("url") || "";
      if (!originOf(target)) return showSetup("Adresa trebuie să înceapă cu https://");
      settings.serverUrl = target;
      saveSettings();
      return openApp();
    }
    if (url.startsWith("file://")) return;
    if (originOf(url) !== originOf(settings.serverUrl)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("did-fail-load", (_e, code, desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) showSetup(`Nu pot deschide aplicația (${desc}). Verifică internetul sau adresa.`);
  });

  // Închiderea ferestrei: în modul fundal o ascundem în tavă.
  win.on("close", (e) => {
    if (!quitting && settings.backgroundMode) {
      e.preventDefault();
      win.hide();
    }
  });

  openApp();
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, "icon.png"));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("AP Agent");
  const rebuild = () =>
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Deschide AP Agent", click: () => { win.show(); win.focus(); } },
        { label: "Vorbește (Ctrl+Shift+Space)", click: () => { win.show(); send({ type: "talk" }); } },
        { type: "separator" },
        {
          label: "Rămâne pornit în tavă la închidere",
          type: "checkbox",
          checked: settings.backgroundMode,
          click: (item) => { settings.backgroundMode = item.checked; saveSettings(); },
        },
        {
          label: "Pornește odată cu Windows",
          type: "checkbox",
          checked: app.getLoginItemSettings().openAtLogin,
          click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked, args: ["--hidden"] }),
        },
        { label: "Schimbă adresa aplicației…", click: () => { win.show(); showSetup(); } },
        { type: "separator" },
        { label: "Ieșire", click: () => { quitting = true; app.quit(); } },
      ])
    );
  rebuild();
  tray.on("click", () => { win.isVisible() ? win.focus() : win.show(); });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) { win.show(); win.focus(); }
  });

  app.whenReady().then(() => {
    loadSettings();

    // Permisiuni: doar microfonul (și redarea audio), doar pentru adresa aplicației.
    session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
      const fromApp = originOf(details.requestingUrl || wc.getURL()) === originOf(settings.serverUrl);
      const audioOnly = permission === "media" && (details.mediaTypes || []).every((t) => t === "audio");
      // Notificările Windows: pentru memento-uri când fereastra e ascunsă în tavă.
      callback(Boolean(fromApp && (audioOnly || permission === "notifications" || permission === "clipboard-sanitized-write")));
    });

    ipcMain.on("ap:background-mode", (_e, on) => { settings.backgroundMode = Boolean(on); saveSettings(); });
    ipcMain.on("ap:launch-at-login", (_e, on) => app.setLoginItemSettings({ openAtLogin: Boolean(on), args: ["--hidden"] }));
    ipcMain.handle("ap:get-settings", () => ({
      backgroundMode: settings.backgroundMode,
      launchAtLogin: app.getLoginItemSettings().openAtLogin,
      hotkey: "Ctrl+Shift+Space",
    }));
    ipcMain.on("ap:change-server", () => showSetup());

    createWindow();
    createTray();
    if (process.argv.includes("--hidden")) win.hide();

    const ok = globalShortcut.register(HOTKEY, () => {
      win.show();
      win.focus();
      send({ type: "talk" });
    });
    if (!ok) console.warn("Scurtătura Ctrl+Shift+Space e folosită de altă aplicație.");
  });

  app.on("before-quit", () => { quitting = true; });
  app.on("will-quit", () => globalShortcut.unregisterAll());
  app.on("window-all-closed", () => { if (!settings.backgroundMode) app.quit(); });
}
