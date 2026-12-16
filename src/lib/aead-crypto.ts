/**
 * Criptare AEAD AES-256-GCM + PBKDF2-HMAC-SHA256 prin Web Crypto API. NU folosește biblioteca Google Tink.
 */

export const AEAD_ENVELOPE_FORMAT = "ap-aead-aes256gcm-v1" as const;
export const LEGACY_AEAD_ENVELOPE_FORMAT = "google-tink-aead-aes256gcm-v1" as const;

export type SupportedAeadEnvelopeFormat =
  | typeof AEAD_ENVELOPE_FORMAT
  | typeof LEGACY_AEAD_ENVELOPE_FORMAT;

export interface AeadKeysetMetadata {
  primaryKeyId: number;
  keyInfo: {
    typeUrl: string;
    status: "ENABLED" | "DISABLED";
    keyId: number;
    outputPrefixType: "AEAD" | "RAW";
  }[];
}

export interface AeadEncryptedEnvelope {
  format: SupportedAeadEnvelopeFormat;
  keyId: number;
  salt: string; // Base64 16 bytes
  iv: string; // Base64 12 bytes
  ciphertext: string; // Base64 AES-GCM tag-appended
  associatedData: string; // Context bound to ciphertext
  timestamp: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * Derives a 256-bit AES-GCM CryptoKey from a passphrase and 128-bit salt using PBKDF2-HMAC-SHA256.
 */
async function deriveAeadKey(
  passphrase: string,
  salt: Uint8Array,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations: 120_000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    usages
  );
}

/**
 * Encrypts a payload using Web Crypto AES-256-GCM AEAD and always writes the new format `"ap-aead-aes256gcm-v1"`.
 * Tampering with either the ciphertext or `associatedData` causes decryption to fail.
 */
export async function aeadEncrypt(
  plaintext: string,
  passphrase: string,
  associatedData = "ap-agent-memory-context"
): Promise<AeadEncryptedEnvelope> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error("Parola de criptare trebuie să aibă cel puțin 4 caractere.");
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAeadKey(passphrase, salt, ["encrypt"]);

  const enc = new TextEncoder();
  const plaintextBytes = enc.encode(plaintext);
  const adBytes = enc.encode(associatedData);

  const encryptedBuffer = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv as unknown as BufferSource,
      additionalData: adBytes as unknown as BufferSource,
      tagLength: 128,
    },
    key,
    plaintextBytes
  );

  const primaryKeyId = 20261211;

  return {
    format: AEAD_ENVELOPE_FORMAT,
    keyId: primaryKeyId,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    associatedData,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Decrypts an AES-256-GCM AEAD envelope.
 * Accepts both `"ap-aead-aes256gcm-v1"` and the legacy `"google-tink-aead-aes256gcm-v1"` format so saved memories stay readable.
 */
export async function aeadDecrypt(
  envelope: AeadEncryptedEnvelope | string,
  passphrase: string,
  expectedAssociatedData?: string
): Promise<string> {
  const env: AeadEncryptedEnvelope =
    typeof envelope === "string" ? JSON.parse(envelope) : envelope;

  const isSupportedFormat =
    env?.format === AEAD_ENVELOPE_FORMAT || env?.format === LEGACY_AEAD_ENVELOPE_FORMAT;

  if (!isSupportedFormat || !env.salt || !env.iv || !env.ciphertext) {
    throw new Error("Formatul plicului criptat nu este un format AEAD AES-256-GCM valid.");
  }

  const ad = env.associatedData || "";
  if (expectedAssociatedData && ad !== expectedAssociatedData) {
    throw new Error("Datele asociate (contextul de securitate) nu corespund.");
  }

  const salt = base64ToBytes(env.salt);
  const iv = base64ToBytes(env.iv);
  const ciphertextBytes = base64ToBytes(env.ciphertext);
  const key = await deriveAeadKey(passphrase, salt, ["decrypt"]);

  const enc = new TextEncoder();
  const adBytes = enc.encode(ad);

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv as unknown as BufferSource,
        additionalData: adBytes as unknown as BufferSource,
        tagLength: 128,
      },
      key,
      ciphertextBytes as unknown as BufferSource
    );
  } catch {
    throw new Error("Decriptare eșuată: parolă incorectă sau date corupte/tamperate.");
  }

  return new TextDecoder("utf-8").decode(decryptedBuffer);
}

/**
 * Generates an HMAC-SHA256 signature for integrity validation.
 */
export async function aeadComputeMac(
  data: string,
  secretKey: string
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return bytesToBase64(new Uint8Array(signature));
}
