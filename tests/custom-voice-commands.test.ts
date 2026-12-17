import test from "node:test";
import assert from "node:assert/strict";
import {
  foldVoiceInput,
  evaluatePhraseMatch,
  findMatchingCustomVoiceCommand,
  simulateVoiceCommandMatch,
  resolveActionPayload,
} from "../src/sdk/custom-voice-matcher";
import { tryQuickCommand } from "../src/sdk/quick-commands";
import {
  DEFAULT_CUSTOM_VOICE_COMMANDS,
  type CustomVoiceCommand,
} from "../src/lib/custom-voice-commands";

test("Custom Voice Commands: foldVoiceInput strips Romanian diacritics and punctuation", () => {
  const raw = "Mod Conferință, vă rog!";
  const folded = foldVoiceInput(raw);
  assert.equal(folded, "mod conferinta va rog");

  assert.equal(foldVoiceInput("  Ședință   importantă!  "), "sedinta importanta");
  assert.equal(foldVoiceInput("Închidere: Zi."), "inchidere zi");
});

test("Custom Voice Commands: evaluatePhraseMatch handles exact, contains, and regex modes", () => {
  // Contains match
  const containsRes = evaluatePhraseMatch("hei agent sunt la birou acum", "sunt la birou", "contains");
  assert.equal(containsRes.matched, true);
  assert.equal(containsRes.matchType, "contains");

  // Exact match
  const exactFail = evaluatePhraseMatch("hei agent sunt la birou", "sunt la birou", "exact");
  assert.equal(exactFail.matched, false);

  const exactPass = evaluatePhraseMatch("sunt la birou", "sunt la birou", "exact");
  assert.equal(exactPass.matched, true);

  // Regex match
  const regexPass = evaluatePhraseMatch("lansează modul focus", "^lanseaza modul (focus|birou)$", "regex");
  assert.equal(regexPass.matched, true);

  const regexFail = evaluatePhraseMatch("lansează modul distractie", "^lanseaza modul (focus|birou)$", "regex");
  assert.equal(regexFail.matched, false);
});

test("Custom Voice Commands: extracts variable parameters with $1 wildcard", () => {
  const match = evaluatePhraseMatch("adaugă notă pregătire raport anual", "adaugă notă $1", "contains");
  assert.equal(match.matched, true);
  assert.equal(match.extractedParam, "pregatire raport anual");

  const resolved = resolveActionPayload(
    {
      type: "add_task",
      payload: {
        taskTitle: "Sarcină: $1",
        speakText: "Am notat $1 în lista de lucru.",
      },
    },
    match.extractedParam
  );

  assert.equal(resolved.payload.taskTitle, "Sarcină: pregatire raport anual");
  assert.equal(resolved.payload.speakText, "Am notat pregatire raport anual în lista de lucru.");
});

test("Custom Voice Commands: findMatchingCustomVoiceCommand identifies primary triggers and aliases", () => {
  const commands: CustomVoiceCommand[] = [
    {
      id: "cmd-1",
      title: "Pauză",
      triggerPhrase: "iau o pauză",
      aliases: ["pauză de cafea", "merg la cafea"],
      matchType: "contains",
      category: "Personal",
      action: {
        type: "speak_text",
        payload: { speakText: "Pauză plăcută!" },
      },
      active: true,
      executionCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "cmd-2",
      title: "Dezactivat",
      triggerPhrase: "test dezactivat",
      aliases: [],
      matchType: "contains",
      category: "Productivitate",
      action: {
        type: "speak_text",
        payload: { speakText: "Nu ar trebui să ruleze." },
      },
      active: false,
      executionCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  // Match primary
  const primaryMatch = findMatchingCustomVoiceCommand("asistent iau o pauza acum", commands);
  assert.ok(primaryMatch);
  assert.equal(primaryMatch?.command.id, "cmd-1");

  // Match alias
  const aliasMatch = findMatchingCustomVoiceCommand("merg la cafea", commands);
  assert.ok(aliasMatch);
  assert.equal(aliasMatch?.command.id, "cmd-1");

  // Inactive command should NOT match
  const inactiveMatch = findMatchingCustomVoiceCommand("test dezactivat", commands);
  assert.equal(inactiveMatch, null);
});

test("Quick Commands: tryQuickCommand intercepts custom voice commands deterministically", () => {
  const customCommands = [...DEFAULT_CUSTOM_VOICE_COMMANDS];

  const quick = tryQuickCommand("sunt la birou", {
    tasks: [],
    reminders: [],
    routines: [],
    customCommands,
  });

  assert.ok(quick, "Must match custom voice command");
  assert.ok(quick?.command.includes("Sosire la Birou"));
  assert.ok(quick?.reply.includes("Bine ai venit la birou"));
  assert.ok(quick?.dispatchedPrompt?.includes("Fă-mi briefingul"));
  assert.equal(quick?.customCommand?.id, "cvc-office-arrival");
});

test("Simulation Sandbox: returns detailed match diagnostics for user test input", () => {
  const result = simulateVoiceCommandMatch("iau o pauză", DEFAULT_CUSTOM_VOICE_COMMANDS);
  assert.ok(result.matchResult);
  assert.equal(result.matchResult?.command.title, "Pauză de Cafea");
  assert.equal(result.allEvaluations.length, DEFAULT_CUSTOM_VOICE_COMMANDS.length);
  const breakEval = result.allEvaluations.find((e) => e.commandId === "cvc-coffee-break");
  assert.equal(breakEval?.matched, true);
});
