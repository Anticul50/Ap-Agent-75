/** Unelte comune pentru descărcarea modelelor locale (Piper, Whisper): verificare SHA-256 și dezarhivare. */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import os from "node:os";
import { pipeline } from "node:stream/promises";

/** Memoria liberă, în MB, ținând cont și de limita pusă containerului (Cloud Run), nu doar de calculatorul de sub el. */
export function freeMemoryMb(): number {
  return Math.round(Math.min(os.freemem(), process.availableMemory?.() ?? Infinity) / 1048576);
}

/** Dezarhivează un .tar.bz2. Fără programul bzip2 (cum e în AI Studio), decomprimarea se face în Node. */
export async function runTar(archive: string, dest: string, nativeBzip2?: boolean): Promise<void> {
  const native = nativeBzip2 ?? (await hasBzip2());
  const child = spawn("tar", native ? ["-xjf", archive, "-C", dest] : ["-xf", "-", "-C", dest], {
    stdio: [native ? "ignore" : "pipe", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr!.on("data", (d) => (stderr += String(d)));
  const done = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`tar a eșuat (cod ${code}): ${stderr.slice(0, 300)}`))
    );
  });
  if (native) return done;
  const unbzip2 = createRequire(import.meta.url)("unbzip2-stream");
  await Promise.all([done, pipeline(createReadStream(archive), unbzip2(), child.stdin!)]);
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

export function hasCommand(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", `command -v ${name} >/dev/null 2>&1`], { stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

export function hasBzip2(): Promise<boolean> {
  return hasCommand("bzip2");
}
