// Puntea dintre interfața AP Agent și Windows: window.APDesktop (contractul din src/platform/native-bridge.ts).
// Doar funcții mici, fără acces la Node pentru pagină.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("APDesktop", {
  platform: "desktop",
  setBackgroundMode: (on) => ipcRenderer.send("ap:background-mode", Boolean(on)),
  setLaunchAtLogin: (on) => ipcRenderer.send("ap:launch-at-login", Boolean(on)),
  getSettings: () => ipcRenderer.invoke("ap:get-settings"),
  changeServer: () => ipcRenderer.send("ap:change-server"),
});

// Evenimentele din Windows (scurtătura globală, meniul din tavă) ajung în pagină ca „ap-native”.
ipcRenderer.on("ap:event", (_e, detail) => {
  window.dispatchEvent(new CustomEvent("ap-native", { detail }));
});
