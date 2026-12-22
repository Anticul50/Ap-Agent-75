/**
 * Generează artefactele reale de guvernanță AURA Voice Hybrid v1.0.0-RC1
 * în directorul `artifacts/rc1/`:
 * - `source-manifest.json`
 * - `dependency-sbom.json`
 * - `model-manifest.json`
 * - `release-candidate-manifest.json`
 * - `SHA256SUMS`
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { buildReleaseCandidateGovernanceBundle } from "../src/lib/release-candidate-engine";

const workspaceRoot = process.cwd();
const outDir = path.join(workspaceRoot, "artifacts", "rc1");
fs.mkdirSync(outDir, { recursive: true });

const revision = process.env.GITHUB_SHA || "workspace-local-rc1";
const bundle = buildReleaseCandidateGovernanceBundle(workspaceRoot, revision);

const outputs: Array<[string, unknown]> = [
  ["source-manifest.json", bundle.sourceManifest],
  ["dependency-sbom.json", bundle.dependencySbom],
  ["model-manifest.json", bundle.modelManifest],
  ["release-candidate-manifest.json", bundle.releaseCandidateManifest],
];

const checksumLines: string[] = [];

for (const [fileName, data] of outputs) {
  const serialized = `${JSON.stringify(data, null, 2)}\n`;
  const targetPath = path.join(outDir, fileName);
  fs.writeFileSync(targetPath, serialized, "utf8");
  const digest = crypto.createHash("sha256").update(serialized).digest("hex");
  checksumLines.push(`${digest}  ${fileName}`);
}

fs.writeFileSync(path.join(outDir, "SHA256SUMS"), `${checksumLines.join("\n")}\n`, "utf8");

console.log(
  `AURA RC1 manifests generated in artifacts/rc1 (${bundle.sourceManifest.totalTrackedFiles} tracked files, ${bundle.dependencySbom.components.length} SBOM components, releaseAuthorized=${bundle.releaseCandidateManifest.releaseGateReport.releaseAuthorized}).`
);
