/**
 * FEATURE #5: Client-Side Encrypted Backup Utility (AES-256-GCM + PBKDF2-SHA256)
 *
 * All encryption, decryption, and SHA-256 integrity verification execute strictly in the browser
 * via Web Crypto API. The passphrase NEVER leaves the user's device and is never persisted.
 */

import { addOldMessages, allOldMessages, type OldMessage } from "../../lib/chat-history";
import type { ThingRecord } from "../../lib/things";
import type { BusinessArchiveRecord } from "./contracts";

export const BACKUP_FORMAT_TAG = "aura-encrypted-backup-v1";
const PBKDF2_ITERATIONS = 210_000;

export interface AuraBackupPayload {
  format: typeof BACKUP_FORMAT_TAG;
  createdAt: string;
  server: Record<string, any> | null;
  cloudArchive: BusinessArchiveRecord[];
  /** Tot ce ține Aura pe dispozitiv (memorie, sarcini, mementouri, finanțe, setări…), fără chei și parole. */
  localPreferences: Record<string, string>;
  /** Discuțiile vechi (lipsesc din arhivele făcute înainte de 27.12.2026). */
  history?: OldMessage[];
  /** Lucrurile mele, cu poze. */
  things?: ThingRecord[];
}

export interface EncryptedBackupEnvelope {
  format: typeof BACKUP_FORMAT_TAG;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  cipher: "AES-256-GCM";
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  checksumSha256: string;
  createdAt: string;
  summary: {
    cloudRecords: number;
    automationFlows: number;
    workspaceDocs: number;
    workspaceTasks: number;
    tenderKeywords: number;
    localKeys: number;
  };
}

/** Rămân pe dispozitiv: cheile, sesiunile, copiile temporare și urmele de sincronizare. */
const PRIVATE_KEY = /access_key|token|secret|password|parola|cache|session|server_base|fired_keys|tombstones|updated_at|device_(?:group|id|name|done)/i;
export const isBackupKey = (key: string) => /^(?:ap|aura)_[a-z0-9_]+$/i.test(key) && !PRIVATE_KEY.test(key);
const MAX_VALUE = 5_000_000;

/** Unește varianta din arhivă cu cea de pe dispozitiv: nu șterge nimic; la același element rămâne cel mai nou. */
export function mergeStored(local: string | null, saved: string): string {
  if (local === null) return saved;
  try {
    const a = JSON.parse(local);
    const b = JSON.parse(saved);
    if (!Array.isArray(a) || !Array.isArray(b)) return local;
    const idOf = (x: any) => (x && typeof x === "object" ? x.id ?? x.key ?? null : null);
    const time = (x: any) => String(x?.updatedAt || x?.createdAt || "");
    const have = new Map(a.filter((x) => idOf(x) !== null).map((x) => [String(idOf(x)), x]));
    const extra = b.filter((x) => idOf(x) !== null && !have.has(String(idOf(x))));
    const newer = new Map(b.filter((x) => { const mine = have.get(String(idOf(x))); return mine && time(x) > time(mine); }).map((x) => [String(idOf(x)), x]));
    return JSON.stringify([...a.map((x) => newer.get(String(idOf(x))) ?? x), ...extra]);
  } catch {
    return local;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: toArrayBuffer(salt), iterations, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export function collectAllowedLocalPreferences(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const val = key && isBackupKey(key) ? localStorage.getItem(key) : null;
      if (key && val !== null && val.length <= MAX_VALUE) out[key] = val;
    }
  } catch {}
  return out;
}

export const collectHistory = (): Promise<OldMessage[]> => allOldMessages().catch(() => []);
export async function restoreHistory(list: unknown): Promise<number> {
  const ok = (Array.isArray(list) ? list : []).filter((m) => typeof m?.id === "string" && typeof m.text === "string" && Number.isFinite(m.at) && (m.role === "user" || m.role === "model"));
  if (ok.length) await addOldMessages(ok);
  return ok.length;
}

export function applyAllowedLocalPreferences(prefs: Record<string, unknown>): number {
  let restored = 0;
  try {
    for (const [key, val] of Object.entries(prefs)) {
      if (typeof val !== "string" || val.length > MAX_VALUE || !isBackupKey(key)) continue;
      localStorage.setItem(key, mergeStored(localStorage.getItem(key), val));
      restored++;
    }
  } catch (e) {
    throw new Error(`Memoria aplicației e plină: am pus la loc doar ${restored} secțiuni.`);
  }
  return restored;
}

export async function encryptBackupPayload(
  payload: AuraBackupPayload,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error("Parola de criptare trebuie să aibă cel puțin 8 caractere.");
  }
  const serialized = JSON.stringify(payload);
  const checksumSha256 = await sha256Hex(serialized);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    new TextEncoder().encode(serialized)
  );

  const server = (payload.server || {}) as Record<string, any>;
  return {
    format: BACKUP_FORMAT_TAG,
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    cipher: "AES-256-GCM",
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
    checksumSha256,
    createdAt: payload.createdAt,
    summary: {
      cloudRecords: Array.isArray(payload.cloudArchive) ? payload.cloudArchive.length : 0,
      automationFlows: Array.isArray(server.automationFlows) ? server.automationFlows.length : 0,
      workspaceDocs: Number(server.workspace?.docCount) || 0,
      workspaceTasks: Number(server.workspace?.taskCount) || 0,
      tenderKeywords: Array.isArray(server.tenderKeywords) ? server.tenderKeywords.length : 0,
      localKeys: Object.keys(payload.localPreferences || {}).length,
    },
  };
}

export async function decryptAndVerifyBackup(
  rawJson: string,
  passphrase: string
): Promise<{ payload: AuraBackupPayload; envelope: EncryptedBackupEnvelope; integrityVerified: boolean }> {
  if (!passphrase || passphrase.length < 8) {
    throw new Error("Introdu parola de decriptare (minim 8 caractere).");
  }
  let envelope: EncryptedBackupEnvelope;
  try {
    envelope = JSON.parse(rawJson);
  } catch {
    throw new Error("Fișierul selectat nu este o arhivă JSON validă.");
  }

  if (
    !envelope ||
    envelope.format !== BACKUP_FORMAT_TAG ||
    envelope.cipher !== "AES-256-GCM" ||
    envelope.kdf !== "PBKDF2-SHA256" ||
    typeof envelope.saltBase64 !== "string" ||
    typeof envelope.ivBase64 !== "string" ||
    typeof envelope.ciphertextBase64 !== "string" ||
    typeof envelope.checksumSha256 !== "string"
  ) {
    throw new Error("Formatul arhivei nu este recunoscut ca backup criptat AURA v1.");
  }

  const iterations = Number(envelope.iterations) || PBKDF2_ITERATIONS;
  if (iterations < 50_000 || iterations > 1_000_000) {
    throw new Error("Parametrii de derivare a cheii din arhivă sunt invalizi.");
  }

  let plaintext: string;
  try {
    const salt = base64ToBytes(envelope.saltBase64);
    const iv = base64ToBytes(envelope.ivBase64);
    const ciphertext = base64ToBytes(envelope.ciphertextBase64);
    const key = await deriveAesKey(passphrase, salt, iterations);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext)
    );
    plaintext = new TextDecoder().decode(decrypted);
  } catch {
    throw new Error("Parolă incorectă sau arhiva a fost modificată/coruptă.");
  }

  const computedHash = await sha256Hex(plaintext);
  if (computedHash !== envelope.checksumSha256) {
    throw new Error("Verificarea de integritate (SHA-256) a eșuat. Restaurarea a fost oprită.");
  }

  const payload = JSON.parse(plaintext) as AuraBackupPayload;
  if (!payload || payload.format !== BACKUP_FORMAT_TAG) {
    throw new Error("Conținutul decriptat al arhivei este invalid.");
  }

  return { payload, envelope, integrityVerified: true };
}

export function triggerEncryptedBackupDownload(envelope: EncryptedBackupEnvelope): void {
  const dateTag = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `aura-backup-criptat-${dateTag}.aura.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
