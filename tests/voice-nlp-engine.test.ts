import test from "node:test";
import assert from "node:assert/strict";
import {
  segmentCompoundSpeech,
  extractRomanianTemporalEntity,
  extractPriorityAndCategory,
  extractCompanyEntity,
  synthesizeNaturalSpokenResponse,
  analyzeComplexVoiceCommand,
  parseIntentFromSegment,
} from "../src/sdk/voice-nlp-engine";
import type { Task, Reminder, Routine } from "../src/lib/agent-types";
import type { CustomVoiceCommand } from "../src/lib/custom-voice-commands";

test("Voice NLP Engine: segmentCompoundSpeech decomposes multi-intent Romanian utterances", () => {
  const utterance =
    "Adaugă o sarcină urgentă să trimit dosarul UPA către Dedeman SRL, amintește-mi mâine dimineață la 9 despre asta și fă-mi briefingul.";

  const segments = segmentCompoundSpeech(utterance);
  assert.ok(segments.length >= 3, `Expected at least 3 segments, got ${segments.length}: ${JSON.stringify(segments)}`);
  
  // Verify key actions are preserved in separate segments
  assert.ok(segments.some((s) => s.toLowerCase().includes("sarcin") || s.toLowerCase().includes("dosarul")));
  assert.ok(segments.some((s) => s.toLowerCase().includes("aminte") || s.toLowerCase().includes("mâine")));
  assert.ok(segments.some((s) => s.toLowerCase().includes("briefing")));
});

test("Voice NLP Engine: segmentCompoundSpeech handles connectors like 'după care', 'totodată', 'și apoi'", () => {
  const utterance =
    "Deschide modulul Hunter, după care pune un memento peste 30 de minute și apoi arată-mi lista de sarcini.";
  const segments = segmentCompoundSpeech(utterance);

  assert.ok(segments.length >= 3, `Expected at least 3 segments, got: ${JSON.stringify(segments)}`);
  assert.ok(segments[0]!.toLowerCase().includes("hunter"));
  assert.ok(segments[1]!.toLowerCase().includes("memento"));
  assert.ok(segments[2]!.toLowerCase().includes("sarcini"));
});

test("Voice NLP Engine: extractRomanianTemporalEntity extracts relative and absolute timestamps", () => {
  // Relative minutes
  const t1 = extractRomanianTemporalEntity("amintește-mi peste 45 de minute să beau apă");
  assert.ok(t1, "Failed to extract relative 45 minutes");
  assert.equal(t1?.granularity, "minutes");
  assert.equal(t1?.relativeOffsetMinutes, 45);

  // Tomorrow morning at 9
  const t2 = extractRomanianTemporalEntity("notifică-mă mâine dimineață la 9 despre ședință");
  assert.ok(t2, "Failed to extract 'mâine dimineață la 9'");
  assert.ok(t2?.formattedTime?.includes("09:00") || t2?.formattedTime?.includes("09:00:00"));
  assert.equal(t2?.isTomorrow, true);

  // Tonight at 20:30
  const t3 = extractRomanianTemporalEntity("pune o alarmă diseară la 20:30");
  assert.ok(t3, "Failed to extract 'diseară la 20:30'");
  assert.ok(t3?.formattedTime?.includes("20:30"));

  // Relative hours
  const t4 = extractRomanianTemporalEntity("sună peste 2 ore");
  assert.ok(t4, "Failed to extract 2 hours");
  assert.equal(t4?.relativeOffsetMinutes, 120);
});

test("Voice NLP Engine: extractPriorityAndCategory detects operational tags from Romanian keywords", () => {
  // Priority: Urgent / Critic
  const ep1 = extractPriorityAndCategory("adaugă o sarcină critică și urgentă de muncă");
  assert.equal(ep1.priority, "ridicată");
  assert.equal(ep1.category, "Muncă");

  // Priority: Scăzută / Personal
  const ep2 = extractPriorityAndCategory("o notă de prioritate scăzută personală să cumpăr lapte");
  assert.equal(ep2.priority, "scăzută");
  assert.equal(ep2.category, "Personal");

  // Category: Sănătate
  const ep3 = extractPriorityAndCategory("fă o programare la medic pentru sănătate");
  assert.equal(ep3.category, "Sănătate");

  // Category: Sistem
  const ep4 = extractPriorityAndCategory("rulează verificarea de securitate a sistemului");
  assert.equal(ep4.category, "Sistem");
});

test("Voice NLP Engine: extractCompanyEntity extracts CUI and company names", () => {
  const c1 = extractCompanyEntity("verifică CUI 14399840 pentru cota de handicap");
  assert.ok(c1);
  assert.equal(c1?.cui, "14399840");

  const c2 = extractCompanyEntity("tranzacție cu Dedeman SRL pentru achiziții");
  assert.ok(c2);
  assert.ok(c2?.name.includes("Dedeman"));
  assert.equal(c2?.legalForm, "SRL");

  const c3 = extractCompanyEntity("parteneriat cu OMV Petrom SA");
  assert.ok(c3);
  assert.ok(c3?.name.includes("OMV Petrom"));
  assert.equal(c3?.legalForm, "SA");
});

test("Voice NLP Engine: parseIntentFromSegment classifies Romanian operational intents", () => {
  const context = {
    tasks: [],
    reminders: [],
    routines: [],
    customCommands: [],
  };

  const i1 = parseIntentFromSegment("adaugă o sarcină urgentă de muncă să finalizez raportul", context);
  assert.equal(i1.type, "ADD_TASK");
  assert.equal(i1.actionPayload.priority, "ridicată");
  assert.equal(i1.actionPayload.category, "Muncă");

  const i2 = parseIntentFromSegment("amintește-mi peste 15 minute să trimit emailul", context);
  assert.equal(i2.type, "ADD_REMINDER");
  assert.ok(i2.actionPayload.remindAt);

  const i3 = parseIntentFromSegment("fă-mi briefingul de dimineață", context);
  assert.equal(i3.type, "BRIEFING");

  const i4 = parseIntentFromSegment("caută companii cu CUI 14399840", context);
  assert.equal(i4.type, "SEARCH_HUNTER");
  assert.equal(i4.actionPayload.cui, "14399840");

  const i5 = parseIntentFromSegment("deschide secțiunea de memento-uri", context);
  assert.equal(i5.type, "NAVIGATE_VIEW");
  assert.equal(i5.actionPayload.view, "routines");
});

test("Voice NLP Engine: analyzeComplexVoiceCommand produces end-to-end plan & natural Romanian response", () => {
  const mockTasks: Task[] = [];
  const mockReminders: Reminder[] = [];
  const mockRoutines: Routine[] = [];
  const mockCommands: CustomVoiceCommand[] = [];

  const analysis = analyzeComplexVoiceCommand(
    "Adaugă o sarcină urgentă să trimit dosarul UPA către Dedeman SRL, amintește-mi mâine dimineață la 9 despre asta și fă-mi briefingul.",
    {
      tasks: mockTasks,
      reminders: mockReminders,
      routines: mockRoutines,
      customCommands: mockCommands,
    }
  );

  assert.equal(analysis.isCompound, true);
  assert.ok(analysis.segmentsCount >= 3);
  assert.ok(analysis.intents.length >= 3);
  assert.ok(analysis.suggestedActions.length >= 2);

  // Spoken natural Romanian response must be fluent and conversational
  assert.ok(analysis.naturalSpokenResponse.length > 20);
  assert.ok(
    analysis.naturalSpokenResponse.toLowerCase().includes("sarcin") ||
    analysis.naturalSpokenResponse.toLowerCase().includes("notat") ||
    analysis.naturalSpokenResponse.toLowerCase().includes("adaugat")
  );
  assert.ok(
    analysis.naturalSpokenResponse.toLowerCase().includes("memento") ||
    analysis.naturalSpokenResponse.toLowerCase().includes("reamintesc") ||
    analysis.naturalSpokenResponse.toLowerCase().includes("programat")
  );

  // Verify execution plan has suggested actions
  const taskAction = analysis.suggestedActions.find((a) => a.type === "add_task");
  assert.ok(taskAction, "Missing suggested add_task action");
  assert.equal(taskAction?.priority || (taskAction as any)?.payload?.priority, "ridicată");

  const reminderAction = analysis.suggestedActions.find((a) => a.type === "add_reminder");
  assert.ok(reminderAction, "Missing suggested add_reminder action");
  assert.ok(reminderAction?.remindAt || (reminderAction as any)?.payload?.remindAt);
});

test("Voice NLP Engine: synthesizeNaturalSpokenResponse blends multiple actions smoothly", () => {
  const sampleIntents = [
    {
      id: "intent-1",
      type: "ADD_TASK" as const,
      confidence: 0.95,
      rawSegment: "adaugă o sarcină să trimit contractul",
      entities: {},
      actionPayload: { taskTitle: "Să trimit contractul", priority: "ridicată" as const },
    },
    {
      id: "intent-2",
      type: "ADD_REMINDER" as const,
      confidence: 0.92,
      rawSegment: "amintește-mi peste 30 de minute",
      entities: {},
      actionPayload: { reminderTitle: "Să trimit contractul", remindAt: "2026-12-17T14:30:00" },
    },
  ];

  const speech = synthesizeNaturalSpokenResponse(sampleIntents, {
    taskCount: 1,
    reminderCount: 1,
    briefingRequested: false,
    hunterSearchRequested: false,
  });

  assert.ok(speech.includes("sarcin") || speech.includes("lucru") || speech.includes("notat"));
  assert.ok(speech.includes("memento") || speech.includes("reamint"));
  // Ensure no AI boilerplate slop
  assert.ok(!speech.toLowerCase().includes("as an ai"));
  assert.ok(!speech.toLowerCase().includes("cum te mai pot ajuta"));
});
