import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  APCleanRoomEngine,
  APContractAnalyzer,
  DEFAULT_AP_CLEAN_ROOM_POLICY,
} from "../src/lib/clean-room-engine";
import { markdownToDocx, safeFileName } from "../src/lib/doc-export";

test("Module 019: APCleanRoomEngine detects contract collisions, enforces evidence & blocks unvalidated candidates", async () => {
  const analyzer = new APContractAnalyzer();
  const engine = new APCleanRoomEngine([analyzer], DEFAULT_AP_CLEAN_ROOM_POLICY);

  const report = await engine.scan({
    revision: "baseline-019",
    files: {
      "src/sdk/a.ts": "export type MemoryLevelId = 'L1';\n",
      "src/sdk/b.ts": "export type MemoryLevelId = 'L2';\n",
      "src/a.kt": "package com.accesspower.aura.voice\nclass DuplicateClass {}\n",
      "src/b.kt": "package com.accesspower.aura.voice\nclass DuplicateClass {}\n",
    },
  });

  assert.equal(report.state, "REVIEW_REQUIRED");
  assert.equal(report.releaseEligible, false);
  assert.equal(report.totalFindings, 4);
  assert.equal(report.highRiskFindings, 4);

  // Unverified Kotlin finding must NOT be approvable
  const ktFinding = report.findings.find((f) => f.location.file.endsWith(".kt"))!;
  assert.equal(ktFinding.evidence, "UNVERIFIED");
  assert.throws(() => engine.approveFinding(ktFinding.id, true));

  // Static-analysis TypeScript finding can be approved only by authorized user
  const tsFindings = report.findings.filter((f) => f.location.file.endsWith(".ts"));
  assert.throws(() => engine.approveFinding(tsFindings[0]!.id, false));
  for (const f of tsFindings) {
    engine.approveFinding(f.id, true);
  }

  // Missing accessibility/security pass blocks candidate
  const blocked = await engine.validateCandidate(
    {
      revision: "candidate-019",
      files: { "src/sdk/a.ts": "export type MemoryLevelId = 'L1';\n" },
    },
    {
      baselineRevision: "baseline-019",
      candidateRevision: "candidate-019",
      compilationPassed: true,
      unitTestsPassed: true,
      integrationTestsPassed: true,
      accessibilityTestsPassed: false,
      securityTestsPassed: true,
      costGuardTestsPassed: true,
      publicContractsPreserved: true,
      evidenceReferences: ["tsc --noEmit"],
    },
    new Set(tsFindings.map((f) => f.id))
  );
  assert.equal(blocked.state, "BLOCKED");
  assert.equal(blocked.releaseEligible, false);

  // Clean candidate with full evidence transitions resolved findings cleanly
  const resolved = await engine.validateCandidate(
    {
      revision: "candidate-019-clean",
      files: { "src/sdk/a.ts": "export type MemoryLevelId = 'L1';\n" },
    },
    {
      baselineRevision: "baseline-019",
      candidateRevision: "candidate-019-clean",
      compilationPassed: true,
      unitTestsPassed: true,
      integrationTestsPassed: true,
      accessibilityTestsPassed: true,
      securityTestsPassed: true,
      costGuardTestsPassed: true,
      publicContractsPreserved: true,
      evidenceReferences: ["tsc --noEmit", "npm test"],
    },
    new Set(tsFindings.map((f) => f.id))
  );
  assert.equal(resolved.state, "REVIEW_REQUIRED");
  assert.equal(resolved.releaseEligible, false);
});

test("Module 019: real workspace scan on src/ detects exact TypeScript contract duplicates and dynamic jszip works", async () => {
  const sdkTypes = fs.readFileSync(path.resolve("src/sdk/types.ts"), "utf8");
  const voiceTypes = fs.readFileSync(
    path.resolve("src/voice-hybrid/lib/memory/memory-intelligence.ts"),
    "utf8"
  );
  const engine = new APCleanRoomEngine([new APContractAnalyzer()]);
  const report = await engine.scan({
    revision: "workspace-check",
    files: {
      "src/sdk/types.ts": sdkTypes,
      "src/voice-hybrid/lib/memory/memory-intelligence.ts": voiceTypes,
    },
  });
  assert.ok(report.findings.some((f) => f.description.includes("EpistemicStatus")));

  const blob = await markdownToDocx("Test Clean Room", "# Titlu\n- Element");
  assert.ok(blob.size > 0);
  assert.equal(safeFileName("Raport: AURA/019"), "Raport AURA 019");
});
