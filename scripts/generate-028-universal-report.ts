/**
 * Generează rapoartele reale de guvernanță pentru Modulul 028 (Universal Voice Infrastructure)
 * în `artifacts/universal-voice-028/`:
 * - `provider-compatibility-report.json`
 * - `implementation-status-report.json`
 * - `SHA256SUMS`
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  AP_UNIVERSAL_20_PRINCIPLES,
  AP_UNIVERSAL_7_LAYERS,
  AP_UNIVERSAL_REPRESENTATIVE_CATALOG,
  AP_ECOSYSTEM_INTEROP_BOUNDARIES,
  build028ImplementationStatusReport,
  runUniversalVoiceVerticalSlice,
} from "../src/lib/universal-voice-infrastructure";

async function main() {
  const outDir = path.join(process.cwd(), "artifacts", "universal-voice-028");
  fs.mkdirSync(outDir, { recursive: true });

  const verticalSlice = await runUniversalVoiceVerticalSlice();
  const statusReport = build028ImplementationStatusReport();

  const providerCompatibilityReport = {
    generatedAtIso: new Date().toISOString(),
    principlesCount: AP_UNIVERSAL_20_PRINCIPLES.length,
    layersCount: AP_UNIVERSAL_7_LAYERS.length,
    ecosystemBoundaries: AP_ECOSYSTEM_INTEROP_BOUNDARIES,
    providers: AP_UNIVERSAL_REPRESENTATIVE_CATALOG,
    verticalSliceSandboxVerification: verticalSlice,
  };

  const files: Array<[string, unknown]> = [
    ["provider-compatibility-report.json", providerCompatibilityReport],
    ["implementation-status-report.json", statusReport],
  ];

  const checksums: string[] = [];
  for (const [name, data] of files) {
    const json = `${JSON.stringify(data, null, 2)}\n`;
    fs.writeFileSync(path.join(outDir, name), json, "utf8");
    const hash = crypto.createHash("sha256").update(json).digest("hex");
    checksums.push(`${hash}  ${name}`);
  }

  fs.writeFileSync(path.join(outDir, "SHA256SUMS"), `${checksums.join("\n")}\n`, "utf8");
  console.log(
    `028 Universal Voice reports generated (${AP_UNIVERSAL_REPRESENTATIVE_CATALOG.length} representative providers, ${verticalSlice.completedSteps.length}/13 vertical slice steps passed, geminiLiveBaselineTouched=${verticalSlice.geminiLiveBaselineTouched}).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
