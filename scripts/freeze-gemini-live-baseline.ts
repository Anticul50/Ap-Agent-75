/**
 * Script aditiv pentru înghețarea manifestului P0 PROTECTED BASELINE
 * al infrastructurii vocale Gemini Live existente în `artifacts/p0-gemini-live/`.
 * Nu modifică niciun fișier protejat; citește exclusiv și calculează amprentele SHA-256 reale.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { buildProtectedBaselineManifest } from "../src/lib/gemini-live-protection";

const workspaceRoot = process.cwd();
const outDir = path.join(workspaceRoot, "artifacts", "p0-gemini-live");
fs.mkdirSync(outDir, { recursive: true });

let gitRevision = "NO_GIT_COMMIT";
try {
  gitRevision = execSync("git rev-parse HEAD", { cwd: workspaceRoot, stdio: ["ignore", "pipe", "ignore"] })
    .toString("utf8")
    .trim();
} catch {
  gitRevision = "NO_GIT_COMMIT";
}

const manifest = buildProtectedBaselineManifest(workspaceRoot, gitRevision);
const manifestPath = path.join(outDir, "protected-baseline-manifest.json");
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

const shaLines = manifest.protectedFiles.map((f) => `${f.sha256}  ${f.path}`);
fs.writeFileSync(path.join(outDir, "SHA256SUMS"), `${shaLines.join("\n")}\n`, "utf8");

console.log(
  `P0 Gemini Live Protected Baseline frozen: ${manifest.protectedFiles.length} protected files hashed (git=${gitRevision}).`
);
