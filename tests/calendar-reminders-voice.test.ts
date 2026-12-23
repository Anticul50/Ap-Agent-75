import test from "node:test";
import assert from "node:assert/strict";
import { tryQuickCommand } from "../src/sdk/quick-commands";
import { analyzeComplexVoiceCommand, parseIntentFromSegment } from "../src/sdk/voice-nlp-engine";
import { classifyAction, describeAction } from "../src/sdk/action-policy";
import type { CalendarEvent, Reminder, Routine } from "../src/lib/agent-types";

const mockCalendarEvents: CalendarEvent[] = [
  {
    id: "cal-1",
    title: "Ședință Proiect Access Power",
    startIso: "2026-12-18T10:00",
    endIso: "2026-12-18T11:00",
    location: "Google Meet",
  },
  {
    id: "cal-2",
    title: "Apel Client UPA",
    startIso: "2026-12-18T14:30",
    endIso: "2026-12-18T15:00",
  },
];

const mockReminders: Reminder[] = [
  {
    id: "rem-1",
    title: "Trimitere raport financiar",
    remindAt: "2026-12-18T16:00",
    repeat: "once",
    active: true,
    fired: false,
  },
  {
    id: "rem-2",
    title: "Verificare stoc UPA",
    remindAt: "2026-12-18T18:00",
    repeat: "once",
    active: true,
    fired: false,
  },
];

const mockRoutines: Routine[] = [
  {
    id: "rt-1",
    title: "Briefing de dimineață",
    triggerTime: "08:30",
    days: "Luni-Vineri",
    prompt: "Fă-mi briefingul de dimineață.",
    active: true,
  },
];

test("Voice Assistant: Quick command creates calendar event with date and time", () => {
  const res = tryQuickCommand("adaugă în calendar Ședință Buget mâine la 11:00", {
    calendarEvents: mockCalendarEvents,
  });

  assert.ok(res, "Expected command to match");
  assert.equal(res?.command, "calendar_create");
  assert.ok(res?.reply.includes("Ședință Buget") || res?.reply.includes("calendar"));
  assert.equal(res?.actions.length, 1);
  const act = res?.actions[0];
  assert.equal(act?.type, "create_calendar_event");
  assert.ok(act?.title?.toLowerCase().includes("ședință buget"));
  assert.ok(act?.startIso?.includes("11:00"));
});

test("Voice Assistant: Quick command reads calendar events", () => {
  const res1 = tryQuickCommand("ce am în calendar", {
    calendarEvents: mockCalendarEvents,
  });

  assert.ok(res1, "Expected calendar read match");
  assert.equal(res1?.command, "calendar_read");
  assert.ok(res1?.reply.includes("Ședință Proiect Access Power"));
  assert.equal(res1?.actions[0]?.type, "read_calendar_events");

  // Empty calendar
  const resEmpty = tryQuickCommand("citește calendarul", {
    calendarEvents: [],
  });
  assert.ok(resEmpty);
  assert.ok(resEmpty?.reply.includes("Nu ai niciun eveniment") || resEmpty?.reply.includes("Nu ai evenimente"));
});

test("Voice Assistant: Quick command edits/reschedules calendar event", () => {
  const res = tryQuickCommand("modifică evenimentul Ședință Proiect la ora 16:30", {
    calendarEvents: mockCalendarEvents,
  });

  assert.ok(res, "Expected edit calendar event match");
  assert.equal(res?.command, "calendar_edit");
  assert.equal(res?.actions.length, 1);
  const act = res?.actions[0];
  assert.equal(act?.type, "edit_calendar_event");
  assert.ok(act?.query?.toLowerCase().includes("ședință proiect"));
  assert.ok(act?.startIso?.includes("16:30"));
  assert.ok(res?.reply.includes("16:30"));
});

test("Voice Assistant: Quick command reads active reminders", () => {
  const res = tryQuickCommand("ce mementouri am active", {
    reminders: mockReminders,
  });

  assert.ok(res, "Expected read reminders match");
  assert.equal(res?.command, "memento-uri");
  assert.ok(res?.reply.includes("Trimitere raport financiar"));
  assert.equal(res?.actions[0]?.type, "read_reminders");

  const resAlt = tryQuickCommand("citește-mi mementourile", {
    reminders: mockReminders,
  });
  assert.ok(resAlt);
  assert.equal(resAlt?.command, "memento-uri");
});

test("Voice Assistant: Quick command edits reminder to a new hour", () => {
  const res = tryQuickCommand("modifică mementoul raport financiar la ora 19:00", {
    reminders: mockReminders,
  });

  assert.ok(res, "Expected edit reminder match");
  assert.equal(res?.command, "memento_edit");
  assert.equal(res?.actions.length, 1);
  const act = res?.actions[0];
  assert.equal(act?.type, "edit_reminder");
  assert.ok(act?.query?.toLowerCase().includes("raport financiar"));
  assert.ok(act?.remindAt?.includes("19:00"));
});

test("Voice Assistant: Quick command postpones reminder by relative offset", () => {
  const res = tryQuickCommand("amână mementoul raport cu 15 minute", {
    reminders: mockReminders,
  });

  assert.ok(res, "Expected postpone reminder match");
  assert.equal(res?.command, "memento_edit");
  assert.ok(res?.reply.includes("reprogramat") || res?.reply.includes("raport"));
  const act = res?.actions[0];
  assert.equal(act?.type, "edit_reminder");
  assert.ok(act?.query?.toLowerCase().includes("raport"));
  assert.ok(act?.remindAt);
});

test("Voice NLP Engine: Multi-intent complex voice command with calendar and reminder", () => {
  const utterance =
    "Adaugă în calendar Ședință Partener mâine la 10:00 și amintește-mi să trimit raportul diseară la 20:00";
  const nlp = analyzeComplexVoiceCommand(utterance, {
    calendarEvents: mockCalendarEvents,
    reminders: mockReminders,
    routines: mockRoutines,
  });

  assert.ok(nlp.isCompound, "Expected compound command detection");
  assert.ok(nlp.intents.length >= 2, `Expected at least 2 intents, got ${nlp.intents.length}`);

  const hasCal = nlp.intents.some((i) => i.type === "CREATE_CALENDAR_EVENT");
  const hasRem = nlp.intents.some((i) => i.type === "ADD_REMINDER");
  assert.ok(hasCal, "Expected CREATE_CALENDAR_EVENT intent");
  assert.ok(hasRem, "Expected ADD_REMINDER intent");

  assert.ok(nlp.suggestedActions.some((a) => a.type === "create_calendar_event"));
  assert.ok(nlp.suggestedActions.some((a) => a.type === "add_reminder"));
  assert.ok(nlp.naturalSpokenResponse.length > 10);
});

test("Voice NLP Engine: Parse individual calendar intents", () => {
  const intent1 = parseIntentFromSegment("pune în calendar Întâlnire Management la ora 15:00", {
    calendarEvents: mockCalendarEvents,
  });
  assert.equal(intent1.type, "CREATE_CALENDAR_EVENT");
  assert.ok(intent1.actionPayload.title?.includes("Întâlnire Management"));

  const intent2 = parseIntentFromSegment("modifică întâlnirea din calendar la ora 17:00", {
    calendarEvents: mockCalendarEvents,
  });
  assert.equal(intent2.type, "EDIT_CALENDAR_EVENT");

  const intent3 = parseIntentFromSegment("arată-mi calendarul pentru astăzi", {
    calendarEvents: mockCalendarEvents,
  });
  assert.equal(intent3.type, "READ_CALENDAR_EVENTS");
});

test("Action Policy: Calendar and reminder operations are classified as SAFE", () => {
  assert.equal(
    classifyAction({ type: "create_calendar_event", title: "Test Event" }),
    "safe"
  );
  assert.equal(
    classifyAction({ type: "edit_calendar_event", title: "Test Event" }),
    "safe"
  );
  assert.equal(
    classifyAction({ type: "read_calendar_events" }),
    "safe"
  );
  assert.equal(
    classifyAction({ type: "delete_calendar_event", title: "Test Event" }),
    "confirm"
  );
  assert.equal(
    classifyAction({ type: "edit_reminder", title: "Test Reminder" }),
    "safe"
  );
  assert.equal(
    classifyAction({ type: "read_reminders" }),
    "safe"
  );

  // Check Romanian descriptions
  assert.ok(describeAction({ type: "create_calendar_event", title: "Exemplu" }).includes("calendar"));
  assert.ok(describeAction({ type: "edit_reminder", title: "Exemplu" }).includes("memento"));
  assert.ok(describeAction({ type: "read_calendar_events" }).includes("calendar"));
});
