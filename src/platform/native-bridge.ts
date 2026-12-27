import { getAccessKey } from "../lib/access-key";
import { apiOrigin } from "../lib/server-base";
/**
 * Stratul de platformă: același cod de interfață rulează în browser, în aplicația Android și pe desktop.
 *
 * - Android: aplicația nativă (apps/android) expune `window.APNative` și trimite evenimente
 *   prin `window.dispatchEvent(new CustomEvent("ap-native", { detail }))`.
 * - Desktop: aplicația Electron (apps/desktop) expune `window.APDesktop`.
 * - Browser: niciuna; ascultarea merge doar cât timp pagina e deschisă.
 */

export type Platform = "android" | "desktop" | "web";

export interface BackgroundListenOptions {
  /** Interval de liniște, ex. „23:00”–„07:00”: nu se trimite nimic în acest interval. */
  quietFrom?: string;
  quietTo?: string;
  /** Adresa serverului AP Agent (implicit: pagina curentă). */
  serverUrl?: string;
}

export type NativeEvent =
  | { type: "state"; state: "off" | "starting" | "listening" | "paused" | "quiet" | "error"; detail?: string }
  | { type: "wake"; rest: string }
  | { type: "command"; text: string }
  | { type: "talk" } // butonul „Vorbește” din notificare
  | { type: "error"; message: string }
  | { type: "llm"; id: string; ok: boolean; text?: string; error?: string; model?: string; backend?: string; ms?: number }
  | { type: "notification"; item: PhoneNotification }
  | { type: "lock_reply" } // ai apăsat sau ai scris într-o notificare a Aurei; se ia cu takeLockReplies()
  | { type: "shared" } // ecranul prins sau ceva trimis cu „Distribuie”; se ia cu takeShared()
  | { type: "hands"; op: "yes" | "no" | "stop" } // apăsat în bara de peste altă aplicație
  | { type: "photos"; status: { done: number; total: number; running: boolean } }
  | { type: "media_access"; ok: boolean }
  | { type: "deleted"; ok: boolean }
  | { type: "voicecheck"; report: Record<string, any> }
  | { type: "offline_voice"; phase: "listening" | "partial" | "result" | "error" | "spoken" | "speak_error"; text: string };

export interface PhoneNotification {
  key: string;
  pkg: string;
  app: string;
  title: string;
  text: string;
  category: string;
  at: number;
  /** Se poate răspunde direct din notificare. */
  reply?: boolean;
}

interface APNativeApi {
  platform(): string;
  startBackgroundListening(optionsJson: string): void;
  stopBackgroundListening(): void;
  getStatus(): string;
  setSpeaking(speaking: boolean): void;
  openBatterySettings?(): void;
  scheduleReminders?(remindersJson: string): void;
  openExactAlarmSettings?(): void;
  canScheduleExactAlarms?(): boolean;
  // Modelul AI de pe telefon (LiteRT-LM)
  localModelStatus?(): string;
  voiceOfflineCheck?(download: boolean): void;
  // Vocea fără internet, cu ce are telefonul
  offlineCanListen?(): boolean;
  offlineListen?(): void;
  offlineSpeak?(text: string): void;
  offlineVoiceStop?(): void;
  // Ecranul, „Distribuie” și tastatura de dictare
  takeShared?(): string;
  addScreenTile?(): string;
  openKeyboardSettings?(): string;
  chooseKeyboard?(): string;
  // Comenzile telefonului: "" = a reușit, altfel motivul (volumul întoarce nivelul nou)
  listApps?(): string;
  openApp?(pkg: string): string;
  phoneTorch?(on: boolean): string;
  phoneVolume?(level: number): string;
  phoneMedia?(op: string): string;
  // Starea telefonului și fișierele mari; ștergerea o confirmă fereastra Android
  phoneStatus?(): string;
  phoneBigFiles?(): string;
  deleteFiles?(urisJson: string): string;
  openStorageManager?(): string;
  /** kind: "photos" sau "files" (și videouri, sunete). true = are deja voie. */
  mediaAccess?(kind: string): boolean;
  askMediaAccess?(kind: string): string;
  // Căutarea în poze, făcută pe telefon
  photoIndexStatus?(): string;
  photoIndexStart?(): string;
  photoIndexPause?(): void;
  photoIndexForget?(): void;
  photoSearch?(queryJson: string): string;
  photoImage?(id: string): string;
  openPhoto?(id: string): string;
  // Lucrul în alte aplicații (serviciul de accesibilitate „Aura lucrează în aplicații”)
  handsReady?(): boolean;
  openHandsSettings?(): string;
  openAppInfo?(): string;
  handsBegin?(text: string): string;
  handsLook?(): string;
  handsCrop?(index: number): string;
  handsAct?(stepJson: string): string;
  handsSay?(text: string): void;
  handsAsk?(text: string): void;
  handsEnd?(text: string): void;
  saveFile?(name: string, mime: string, base64: string): string;
  localModelDownload?(modelId: string, allowMobileData: boolean): string;
  localModelCancel?(modelId: string): void;
  localModelDelete?(modelId: string): void;
  localModelSetActive?(modelId: string): void;
  localModelWarmUp?(): void;
  localModelGenerate?(requestId: string, system: string, prompt: string, temperature: number): void;
  // Notificările de pe telefon
  notificationAccessGranted?(): boolean;
  openNotificationAccessSettings?(): void;
  recentNotifications?(sinceMs: number): string;
  clearNotifications?(): void;
  // Echipa cu aplicația închisă
  setTeamBackground?(on: boolean): void;
  // Serverul ales (aplicația cu interfața inclusă)
  getServerBase?(): string;
  setServerBase?(url: string): void;
  // Răspunsuri din notificări, și de pe ecranul blocat
  lockNotify?(kind: "confirm" | "answer", id: string, title: string, text: string): void;
  lockClear?(): void;
  takeLockReplies?(): string;
  replyToNotification?(key: string, text: string): string;
  teamNotify?(title: string, body: string): void;
  // Vibrații (fără sunet și fără ecran): "" = a reușit, altfel motivul
  vibrate?(patternJson: string): string;
}

interface APHeadlessApi {
  isHeadless(): boolean;
  report(title: string, body: string): void;
}

interface APDesktopApi {
  platform: "desktop";
  setBackgroundMode?(on: boolean): void;
}

declare global {
  interface Window {
    APNative?: APNativeApi;
    APDesktop?: APDesktopApi;
    APHeadless?: APHeadlessApi;
  }
}

export function currentPlatform(): Platform {
  if (typeof window === "undefined") return "web";
  if (window.APNative) return "android";
  if (window.APDesktop) return "desktop";
  return "web";
}

export const isAndroidApp = () => currentPlatform() === "android";
export const isDesktopApp = () => currentPlatform() === "desktop";

/** Rulare ascunsă (fără ecran) pornită de Android ca echipa să lucreze cu aplicația închisă. */
export const isHeadless = (): boolean => {
  try {
    return Boolean(window.APHeadless) || /[?&]apHeadless=/.test(window.location.search);
  } catch {
    return false;
  }
};

/** Abonare la evenimentele aplicației native. Întoarce funcția de dezabonare. */
export function onNativeEvent(handler: (ev: NativeEvent) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail && typeof detail.type === "string") handler(detail as NativeEvent);
  };
  window.addEventListener("ap-native", listener);
  return () => window.removeEventListener("ap-native", listener);
}

export function nativeStartListening(opts: BackgroundListenOptions): boolean {
  if (!window.APNative) return false;
  window.APNative.startBackgroundListening(
    JSON.stringify({ serverUrl: apiOrigin(), accessKey: getAccessKey(), ...opts })
  );
  return true;
}

export function nativeStopListening(): void {
  window.APNative?.stopBackgroundListening();
}

export function nativeSetSpeaking(speaking: boolean): void {
  try {
    window.APNative?.setSpeaking(speaking);
  } catch {}
}

export function nativeOpenBatterySettings(): void {
  try {
    window.APNative?.openBatterySettings?.();
  } catch {}
}

/** Ora curentă e în intervalul de liniște? Acceptă intervale peste miezul nopții. */
export function inQuietHours(from?: string, to?: string, now = new Date()): boolean {
  const parse = (s?: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ""));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const a = parse(from);
  const b = parse(to);
  if (a === null || b === null || a === b) return false;
  const t = now.getHours() * 60 + now.getMinutes();
  return a < b ? t >= a && t < b : t >= a || t < b;
}

/** Android: memento-urile se programează în telefon, ca să sune și cu aplicația închisă. */
export function nativeScheduleReminders(reminders: unknown[]): boolean {
  try {
    if (!window.APNative?.scheduleReminders) return false;
    window.APNative.scheduleReminders(JSON.stringify(reminders));
    return true;
  } catch {
    return false;
  }
}

export function nativeCanScheduleExactAlarms(): boolean {
  try {
    return window.APNative?.canScheduleExactAlarms ? Boolean(window.APNative.canScheduleExactAlarms()) : true;
  } catch {
    return true;
  }
}

export function nativeOpenExactAlarmSettings(): void {
  try {
    window.APNative?.openExactAlarmSettings?.();
  } catch {}
}
