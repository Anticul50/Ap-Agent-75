/**
 * AP AGENT — MEMORY & KNOWLEDGE V2.0 TEST SUITE (APS-MEM-KNOW-v2.0)
 * Verifies memory levels, semantic vector search, epistemic tagging, and integrity hashing.
 */
import test from "node:test";
import assert from "node:assert";
import {
  addMemoryRecord,
  searchMemorySemantic,
  getMemoryKnowledgeStats,
  MEMORY_LEVELS_12_DESC,
  MEMORY_KNOWLEDGE_RED_TEAM_20,
} from "../src/sdk/memory-knowledge-v2";

test("AP Memory & Knowledge V2.0 — Stats & Subsystems", () => {
  const stats = getMemoryKnowledgeStats();
  assert.equal(stats.levelsActive, 12);
  assert.ok(stats.redTeamMechanisms >= 8);
  assert.equal(stats.status, "ACTIVE_VERIFIED");
});

test("AP Memory & Knowledge V2.0 — Record addition and semantic retrieval", () => {
  const rec = addMemoryRecord(
    "Arhitectura AP Agent utilizează standardul APS cu buget 0 EUR.",
    "semantic",
    "test-project",
    "fact",
    ["aps", "arhitectura"]
  );

  assert.equal(rec.projectId, "test-project");
  assert.equal(rec.level, "semantic");
  assert.equal(rec.epistemicStatus, "fact");
  assert.ok(rec.integrityHash.length > 0);

  const results = searchMemorySemantic("standard APS", "test-project", 3);
  assert.ok(results.length > 0);
  assert.equal(results[0].memoryId, rec.memoryId);
});
