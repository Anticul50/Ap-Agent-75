import type { AgentAction, Reminder, Routine, Task } from "../lib/agent-types";
import type { CustomVoiceCommand } from "../lib/custom-voice-commands";
import { findMatchingCustomVoiceCommand } from "./custom-voice-matcher";
import { generateOperationalBriefing } from "./quick-commands";

export type VoiceIntentType =
  | "ADD_TASK"
  | "COMPLETE_TASK"
  | "ADD_REMINDER"
  | "EDIT_REMINDER"
  | "READ_REMINDERS"
  | "CREATE_CALENDAR_EVENT"
  | "EDIT_CALENDAR_EVENT"
  | "READ_CALENDAR_EVENTS"
  | "SCHEDULE_ROUTINE"
  | "BRIEFING"
  | "QUERY_TASKS"
  | "QUERY_REMINDERS"
  | "NAVIGATE_VIEW"
  | "SEARCH_HUNTER"
  | "RESEARCH_CONTROL"
  | "CREATIVE_CONTROL"
  | "BROWSER_CONTROL"
  | "TRIGGER_CUSTOM_COMMAND"
  | "GENERAL_CONVERSATION";

export interface ExtractedEntities {
  temporal?: {
    raw: string;
    isoDate: string;
    isRelative: boolean;
    minutesFromNow?: number;
    relativeOffsetMinutes?: number;
    description: string;
    formattedTime?: string;
    granularity?: "minutes" | "hours" | "day" | "specific_time";
    isTomorrow?: boolean;
  };
  priority?: "ridicată" | "medie" | "scăzută";
  category?: "Muncă" | "Personal" | "Sănătate" | "Sistem";
  companyName?: string;
  name?: string;
  legalForm?: string;
  cui?: string;
  targetView?: string;
  routineSchedule?: {
    triggerTime: string;
    days: string;
  };
}

export interface ParsedVoiceIntent {
  id: string;
  type: VoiceIntentType;
  rawSegment: string;
  confidence: number;
  entities: ExtractedEntities;
  actionPayload: {
    title?: string;
    taskTitle?: string;
    reminderTitle?: string;
    prompt?: string;
    speakText?: string;
    priority?: "ridicată" | "medie" | "scăzută";
    category?: "Muncă" | "Personal" | "Sănătate" | "Sistem";
    remindAt?: string;
    cui?: string;
    task?: {
      title: string;
      category: "Muncă" | "Personal" | "Sănătate" | "Sistem";
      priority: "ridicată" | "medie" | "scăzută";
      dueDate?: string;
    };
    reminder?: {
      title: string;
      remindAt: string;
      repeat?: "once" | "daily" | "weekdays";
    };
    routine?: {
      title: string;
      triggerTime: string;
      days: string;
      prompt: string;
    };
    calendarEvent?: {
      title: string;
      startIso: string;
      endIso?: string;
      location?: string;
    };
    editCalendar?: {
      query: string;
      startIso?: string;
      endIso?: string;
      newTitle?: string;
    };
    editReminder?: {
      query: string;
      remindAt?: string;
      newTitle?: string;
    };
    startIso?: string;
    endIso?: string;
    query?: string;
    view?: string;
    hunterQuery?: string;
    researchControl?: {
      command: "start" | "pause" | "resume" | "cancel" | "status" | "sources" | "set_mode" | "extend_resources";
      profile?: "instant" | "standard" | "deep" | "extended";
      objective?: string;
      requiresConfirmation?: boolean;
    };
    creativeControl?: {
      command: "explore" | "blend" | "pause" | "resume" | "cancel" | "status" | "authorize";
      objective?: string;
      autonomyLevel?: "L0" | "L1" | "L2" | "L3" | "L4" | "L5";
      requiresConfirmation?: boolean;
    };
  };
}

export interface ComplexVoiceCommandAnalysis {
  originalTranscript: string;
  rawUtterance: string;
  isCompound: boolean;
  segmentsCount: number;
  intents: ParsedVoiceIntent[];
  overallConfidence: number;
  naturalSpokenResponse: string;
  suggestedActions: AgentAction[];
  executionPlanSummary: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

const localIso = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function normalizeRomanianText(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/(\d+)\s*[:.]\s*(\d+)/g, "$1:$2")
    .replace(/[.,!?;()"-]+/g, " ")
    .replace(/(?<!\d):|:(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts temporal entity (relative or absolute) from Romanian speech text.
 */
export function extractRomanianTemporalEntity(
  segment: string,
  now = new Date()
): ExtractedEntities["temporal"] | undefined {
  const t = normalizeRomanianText(segment);

  // 1. Relative minutes: "peste 15 minute", "in 30 de minute"
  const minMatch = /\b(?:peste|in)\s+(\d{1,3})\s*(?:de\s*)?min(?:ute)?\b/.exec(t);
  if (minMatch) {
    const mins = Number(minMatch[1]);
    if (mins > 0 && mins <= 1440) {
      const d = new Date(now.getTime() + mins * 60_000);
      const formatted = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
      return {
        raw: minMatch[0],
        isoDate: localIso(d),
        isRelative: true,
        minutesFromNow: mins,
        relativeOffsetMinutes: mins,
        description: `Peste ${mins} minute (${formatted})`,
        formattedTime: formatted,
        granularity: "minutes",
        isTomorrow: false,
      };
    }
  }

  // 2. Relative hours: "peste o ora", "peste 2 ore", "in 3 ore"
  const hrMatch = /\b(?:peste|in)\s+(\d{1,2}|o|doua|trei)\s*(?:de\s*)?ore?\b/.exec(t);
  if (hrMatch) {
    const rawVal = hrMatch[1];
    const hrs = rawVal === "o" ? 1 : rawVal === "doua" ? 2 : rawVal === "trei" ? 3 : Number(rawVal);
    if (hrs > 0 && hrs <= 48) {
      const d = new Date(now.getTime() + hrs * 3600_000);
      const formatted = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
      return {
        raw: hrMatch[0],
        isoDate: localIso(d),
        isRelative: true,
        minutesFromNow: hrs * 60,
        relativeOffsetMinutes: hrs * 60,
        description: `Peste ${hrs} ${hrs === 1 ? "oră" : "ore"} (${formatted})`,
        formattedTime: formatted,
        granularity: "hours",
        isTomorrow: false,
      };
    }
  }

  // 3. Tomorrow morning / tomorrow at hour
  // "maine dimineata la 9", "maine la 14:30", "maine dimineata", "maine la pranz"
  const maineMatch =
    /\bmaine(?:\s+dimineata|\s+seara|\s+la\s+pranz)?(?:\s+(?:la\s*(?:ora\s*)?|ora\s*)(\d{1,2})(?:[:.](\d{2}))?)?\b/.exec(t) ||
    /\bmaine(?:\s+(?:la\s*(?:ora\s*)?|ora\s*)(\d{1,2})(?:[:.](\d{2}))?)?(?:\s+dimineata|\s+seara|\s+la\s+pranz)?\b/.exec(t);

  if (maineMatch) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setSeconds(0, 0);

    let h = 9;
    let m = 0;
    if (maineMatch[1]) {
      h = Number(maineMatch[1]);
      m = maineMatch[2] ? Number(maineMatch[2]) : 0;
    } else if (t.includes("seara")) {
      h = 19;
    } else if (t.includes("la pranz")) {
      h = 13;
    } else {
      h = 9;
    }
    d.setHours(h, m);
    const formatted = `${pad(h)}:${pad(m)}`;
    return {
      raw: maineMatch[0],
      isoDate: localIso(d),
      isRelative: false,
      relativeOffsetMinutes: Math.round((d.getTime() - now.getTime()) / 60_000),
      description: `Mâine la ${formatted}`,
      formattedTime: formatted,
      granularity: "specific_time",
      isTomorrow: true,
    };
  }

  // 4. Today at hour: "azi la 17", "diseara la 20:30", "la ora 16:00"
  const todayHourMatch =
    /\b(?:azi\s+la|astazi\s+la|diseara(?:\s+la)?|la\s+ora)\s+(\d{1,2})(?:[:.](\d{2}))?\b/.exec(t);
  if (todayHourMatch) {
    let h = Number(todayHourMatch[1]);
    const m = todayHourMatch[2] ? Number(todayHourMatch[2]) : 0;
    if (t.includes("diseara") && h < 12) h += 12;

    const d = new Date(now);
    d.setSeconds(0, 0);
    d.setHours(h, m);
    if (d.getTime() < now.getTime()) {
      d.setDate(d.getDate() + 1);
    }
    const formatted = `${pad(h)}:${pad(m)}`;
    return {
      raw: todayHourMatch[0],
      isoDate: localIso(d),
      isRelative: false,
      relativeOffsetMinutes: Math.round((d.getTime() - now.getTime()) / 60_000),
      description: `Azi la ${formatted}`,
      formattedTime: formatted,
      granularity: "specific_time",
      isTomorrow: false,
    };
  }

  return undefined;
}

/**
 * Extracts priority and category entities from Romanian text.
 */
export function extractPriorityAndCategory(segment: string): {
  priority: "ridicată" | "medie" | "scăzută";
  category: "Muncă" | "Personal" | "Sănătate" | "Sistem";
} {
  const t = normalizeRomanianText(segment);

  let priority: "ridicată" | "medie" | "scăzută" = "medie";
  if (/\b(?:urgent[ae]?|critic[ae]?|prioritar[ae]?|prioritate\s+ridicata|prioritate\s+maxima|maxim[ae]?|foc|imediat)\b/.test(t)) {
    priority = "ridicată";
  } else if (/\b(?:scazut[ae]?|prioritate\s+mica|prioritate\s+scazuta|relaxat|cand\s+ai\s+timp|fara\s+graba)\b/.test(t)) {
    priority = "scăzută";
  }

  let category: "Muncă" | "Personal" | "Sănătate" | "Sistem" = "Muncă";
  if (/\b(?:personal[aei]?|acasa|familie|cumparatur[ie]|lapte|copii|prieteni|timp\s+liber)\b/.test(t)) {
    category = "Personal";
  } else if (/\b(?:sanatate|sanitar[ae]?|medic(?:al[ae]?)?|doctor|spital|analize|reteta|sport|sala|alergare|apa|pastil[ae])\b/.test(t)) {
    category = "Sănătate";
  } else if (/\b(?:sistem|backup|securitate|curatare|setari|adk|baza\s+de\s+date)\b/.test(t)) {
    category = "Sistem";
  }

  return { priority, category };
}

/**
 * Extracts possible company name or CUI from Romanian text.
 */
export function extractCompanyEntity(segment: string): {
  name: string;
  companyName: string;
  legalForm?: string;
  cui?: string;
} | undefined {
  if (!segment) return undefined;

  const cuiMatch =
    /\b(?:CUI\s*(?:RO\s*)?|RO\s*)(\d{2,10})\b/i.exec(segment) ||
    /\bCUI\s*[:=]?\s*(\d{2,10})\b/i.exec(segment);
  const cui = cuiMatch ? cuiMatch[1] : undefined;

  const legalFormMatch =
    /\b([A-Z0-9][a-zA-Z0-9\s.&'-]+?\s+(SRL|SA|S\.R\.L\.|S\.A\.|PFA|SNC|Grup|Group))\b/i.exec(segment);

  const prepMatch =
    /\b(?:catre|către|despre|pentru|cu|la|compania|firma|societatea|clientul|partenerul)\s+([A-Z0-9][a-zA-Z0-9\s.&'-]+?(?:\s+(?:SRL|SA|S\.R\.L\.|S\.A\.|PFA|SNC|Grup|Group))?)(?=\s+(?:si|și|sa|să|la|in|în|cu|\.|\,|$))/i.exec(segment);

  const matchedName = legalFormMatch ? legalFormMatch[1] : (prepMatch ? prepMatch[1] : undefined);
  const legalForm = legalFormMatch
    ? (legalFormMatch[2]?.toUpperCase().replace(/\./g, "") as string)
    : undefined;

  if (!matchedName && !cui) return undefined;

  const finalName = (matchedName || `CUI ${cui}`).trim();
  return {
    name: finalName,
    companyName: finalName,
    legalForm,
    cui,
  };
}

/**
 * Cleans extracted title from auxiliary prepositions and conjunctions.
 */
function cleanSegmentTitle(title: string): string {
  let s = title.trim();
  s = s.replace(/^(?:sa|să|ca|sa-mi|să-mi|ca-mi|despre|un|o|task|sarcină|sarcina|de)\s+/i, "");
  s = s.replace(/\s+(?:si|și|apoi|totodata|totodată|maine|mâine|azi|astazi|astăzi|la\s+ora.*)$/i, "");
  s = s.replace(/[.,!?;]+$/, "").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Splits compound spoken command into intent segments using discourse markers.
 */
export function segmentCompoundSpeech(transcript: string): string[] {
  const raw = String(transcript || "").trim();
  if (!raw) return [];

  // Match boundary connectors when followed by action indicators, or commas preceding action verbs
  const splitRegex =
    /(?:,\s*(?:iar|și|si|apoi|după care|dupa care|totodată|totodata|de asemenea)\s+)|(?:\s+(?:și apoi|si apoi|după care|dupa care|totodată|totodata|de asemenea)\s+)|(?:\s*,\s*(?=(?:adaugă|adauga|amintește|aminteste|pune|setează|seteaza|notează|noteaza|adu-mi|fă-mi|fa-mi|deschide|caută|cauta|arată|arata|arată-mi|arata-mi|verifică|verifica|bifează|bifeaza|cercetează|cerceteaza|investighează|investigheaza|suspendă cercetarea|suspenda cercetarea|oprește cercetarea|opreste cercetarea|reia cercetarea)\b))|(?:\s+(?:și|si)\s+(?=(?:adaugă|adauga|creează|creeaza|pune|setează|seteaza|notează|noteaza|amintește|aminteste|adu-mi|fă-mi|fa-mi|spune-mi|bifează|bifeaza|deschide|scanează|scaneaza|caută|cauta|verifică|verifica|arată|arata|arată-mi|arata-mi|cercetează|cerceteaza|investighează|investigheaza)\b))|[;.]\s+/i;

  const parts = raw
    .split(splitRegex)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);

  return parts.length > 0 ? parts : [raw];
}

/**
 * Parses an individual segment into a structured intent with entities.
 */
export function parseIntentFromSegment(
  segment: string,
  contextOrNow?:
    | Date
    | {
        tasks?: Task[];
        reminders?: Reminder[];
        routines?: Routine[];
        calendarEvents?: any[];
        customCommands?: CustomVoiceCommand[];
        now?: Date;
      },
  customCommandsArg: CustomVoiceCommand[] = []
): ParsedVoiceIntent {
  const now =
    contextOrNow instanceof Date
      ? contextOrNow
      : contextOrNow?.now instanceof Date
      ? contextOrNow.now
      : new Date();

  const customCommands =
    Array.isArray(customCommandsArg) && customCommandsArg.length > 0
      ? customCommandsArg
      : contextOrNow && !(contextOrNow instanceof Date) && Array.isArray(contextOrNow.customCommands)
      ? contextOrNow.customCommands
      : [];

  const t = normalizeRomanianText(segment);
  const id = `intent-${Math.random().toString(36).slice(2, 8)}`;
  const temporal = extractRomanianTemporalEntity(segment, now);
  const { priority, category } = extractPriorityAndCategory(segment);
  const company = extractCompanyEntity(segment);
  const companyName = company?.companyName;
  const cui = company?.cui;

  // 1. Check Custom Voice Commands first
  if (customCommands.length > 0) {
    const customMatch = findMatchingCustomVoiceCommand(segment, customCommands);
    if (customMatch) {
      return {
        id,
        type: "TRIGGER_CUSTOM_COMMAND",
        rawSegment: segment,
        confidence: 0.95,
        entities: { temporal, priority, category, companyName, cui, name: company?.name, legalForm: company?.legalForm },
        actionPayload: {
          title: customMatch.command.title,
          speakText: customMatch.resolvedAction.payload.speakText,
          prompt: customMatch.resolvedAction.payload.prompt,
          view: customMatch.resolvedAction.payload.targetView,
        },
      };
    }
  }

  // 2a. Read Calendar / Daily Schedule: "ce am în calendar", "citește calendarul", "programul de azi", "ce program am", "ce evenimente am"
  if (/\b(?:ce\s+am\s+in\s+calendar|ce\s+evenimente\s+am|citeste(?:\s*[- ]?mi)?\s+calendarul|arata(?:\s*[- ]?mi)?\s+calendarul|deschide\s+calendarul|orarul\s+meu|intalnirile\s+mele|programul\s+de\s+azi|ce\s+program\s+am|ce\s+fac\s+astazi|programul\s+zilnic|citeste\s+programul)\b/.test(t)) {
    return {
      id,
      type: "READ_CALENDAR_EVENTS",
      rawSegment: segment,
      confidence: 0.95,
      entities: { temporal },
      actionPayload: {
        title: "Evenimente calendar",
      },
    };
  }

  // 2b. Edit Calendar Event: "modifică evenimentul...", "reprogramează ședința...", "mută întâlnirea..."
  if (/\b(?:modifica|reprogrameaza|muta|schimba)\s+(?:evenimentul|intalnirea|sedinta)(?:\s+din\s+calendar)?\b/.test(t)) {
    const rawQ = segment.replace(
      /^(?:.*?\b(?:modifica|reprogrameaza|muta|schimba)\s+(?:evenimentul|intalnirea|sedinta)(?:\s+din\s+calendar)?\b\s*)/i,
      ""
    );
    const query = cleanSegmentTitle(
      rawQ
        .replace(/\b(?:azi|astazi|maine|poimaine|diseara)\b/gi, " ")
        .replace(/\bla\s+(?:ora\s+)?\d{1,2}(?:[:.]\d{2})?\b/gi, " ")
        .replace(/\b(?:peste|in)\s+\d{1,3}\s*(?:de\s*)?min(?:ute)?\b/gi, " ")
        .replace(/\b(?:peste|in)\s+(?:\d{1,2}|o|doua|trei)\s*(?:de\s*)?ore?\b/gi, " ")
        .trim()
    );
    const startIso = temporal ? temporal.isoDate : localIso(new Date(now.getTime() + 60 * 60_000));
    const endIso = localIso(new Date(new Date(startIso).getTime() + 60 * 60_000));

    return {
      id,
      type: "EDIT_CALENDAR_EVENT",
      rawSegment: segment,
      confidence: 0.94,
      entities: { temporal, priority, category },
      actionPayload: {
        title: query || "Eveniment",
        query: query || "Eveniment",
        startIso,
        endIso,
        editCalendar: {
          query: query || "Eveniment",
          startIso,
          endIso,
        },
      },
    };
  }

  // 2c. Create Calendar Event: "adaugă în calendar...", "pune o întâlnire în calendar...", "programează în calendar..."
  if (
    /\b(?:adauga|pune|creeaza|programeaza)\s+(?:o\s+intalnire|o\s+sedinta|un\s+eveniment)?\s*in calendar\b/.test(t) ||
    /\b(?:eveniment\s+in\s+calendar|intalnire\s+in\s+calendar|sedinta\s+in\s+calendar)\b/.test(t) ||
    (/\bcalendar\b/.test(t) && /\b(?:adauga|pune|creeaza|programeaza)\b/.test(t))
  ) {
    const titleMatch = segment.replace(
      /^(?:.*?\b(?:adauga|pune|creeaza|programeaza)(?:\s+(?:o\s+intalnire|o\s+sedinta|un\s+eveniment))?\s*(?:in|pe)?\s*calendar\b\s*)/i,
      ""
    );
    const title = cleanSegmentTitle(
      titleMatch
        .replace(/\b(?:azi|astazi|maine|poimaine|diseara)\b/gi, " ")
        .replace(/\bla\s+(?:ora\s+)?\d{1,2}(?:[:.]\d{2})?\b/gi, " ")
        .replace(/\b(?:peste|in)\s+\d{1,3}\s*(?:de\s*)?min(?:ute)?\b/gi, " ")
        .replace(/\b(?:peste|in)\s+(?:\d{1,2}|o|doua|trei)\s*(?:de\s*)?ore?\b/gi, " ")
        .trim()
    );
    const startIso = temporal ? temporal.isoDate : localIso(new Date(now.getTime() + 60 * 60_000));
    const endIso = localIso(new Date(new Date(startIso).getTime() + 60 * 60_000));

    return {
      id,
      type: "CREATE_CALENDAR_EVENT",
      rawSegment: segment,
      confidence: 0.94,
      entities: { temporal, priority, category, companyName, cui },
      actionPayload: {
        title: title || "Eveniment Calendar",
        startIso,
        endIso,
        calendarEvent: {
          title: title || "Eveniment Calendar",
          startIso,
          endIso,
        },
      },
    };
  }

  // 2d. Read Reminders: "ce mementouri am", "citește mementourile", "ce alarme am"
  if (/\b(?:ce memento-?uri am|ce alarme am|citeste mementourile|citeste-mi mementourile|spune-mi mementourile)\b/.test(t)) {
    return {
      id,
      type: "READ_REMINDERS",
      rawSegment: segment,
      confidence: 0.95,
      entities: { temporal },
      actionPayload: {
        title: "Mementouri active",
      },
    };
  }

  // 2e. Edit Reminder: "modifică mementoul...", "amână mementoul...", "reprogramează alarma..."
  if (/\b(?:modifica|reprogrameaza|muta|schimba|amana)\s+(?:mementoul|alarma)\b/.test(t)) {
    const rawQ = segment.replace(/^(?:.*?\b(?:modifica|reprogrameaza|muta|schimba|amana)\s+(?:mementoul|alarma)\b\s*)/i, "");
    const cleanQ = cleanSegmentTitle(
      rawQ
        .replace(/\b(?:cu|peste)\s+\d{1,3}\s*(?:de\s*)?min(?:ute)?\b/gi, " ")
        .replace(/\b(?:azi|astazi|maine|diseara)\b/gi, " ")
        .replace(/\bla\s+(?:ora\s+)?\d{1,2}(?:[:.]\d{2})?\b/gi, " ")
        .trim()
    );
    const remindAt = temporal ? temporal.isoDate : localIso(new Date(now.getTime() + 15 * 60_000));
    return {
      id,
      type: "EDIT_REMINDER",
      rawSegment: segment,
      confidence: 0.94,
      entities: { temporal, priority, category },
      actionPayload: {
        title: cleanQ || "Memento",
        query: cleanQ || "Memento",
        remindAt,
        editReminder: {
          query: cleanQ || "Memento",
          remindAt,
        },
      },
    };
  }

  // 2f. Add Reminder: "amintește-mi...", "pune un memento...", "notifică-mă..."
  if (
    /\b(?:aminteste(?:[- ]?mi)?|adu(?:[- ]?mi)? aminte|notifica(?:[- ]?ma)?|pune(?:[- ]?mi)?\s*(?:un\s*)?(?:memento|alarma)|seteaza\s*(?:un\s*)?memento)\b/.test(t) ||
    (temporal && /\b(?:aminteste|notifica|alarma|memento)\b/.test(t))
  ) {
    const titleMatch = segment.replace(
      /^(?:.*?\b(?:aminteste(?:[- ]?mi)?|adu(?:[- ]?mi)? aminte|notifica(?:[- ]?ma)?|pune(?:[- ]?mi)?\s*(?:un\s*)?(?:memento|alarma)|seteaza\s*(?:un\s*)?memento)\b\s*)/i,
      ""
    );
    const title = cleanSegmentTitle(titleMatch || "Memento programat");
    const remindAt = temporal ? temporal.isoDate : localIso(new Date(now.getTime() + 15 * 60_000));

    return {
      id,
      type: "ADD_REMINDER",
      rawSegment: segment,
      confidence: 0.92,
      entities: { temporal, priority, category, companyName, cui, name: company?.name, legalForm: company?.legalForm },
      actionPayload: {
        title,
        reminderTitle: title,
        remindAt,
        reminder: {
          title,
          remindAt,
          repeat: "once",
        },
      },
    };
  }

  // 3. Add Task: "adaugă o sarcină...", "notează sarcina...", "trece pe listă..."
  if (
    /\b(?:adauga|noteaza|creeaza|pune|trece)\s*(?:pe lista|in lista)?\s*(?:ca|sa)?\s*(?:un |o )?(?:task|sarcina|activitate)\b/.test(t) ||
    /\b(?:noteaza-ti|trece pe lista)\b/.test(t)
  ) {
    const titlePart = segment.replace(/^(?:.*?\b(?:adauga|noteaza|creeaza|pune|trece)(?:-ti)?(?:\s+(?:pe lista|in lista))?(?:\s+(?:un|o))?(?:\s+(?:task|sarcina|activitate))?\s*(?:ca|sa|:)?\s*)/i, "");
    const title = cleanSegmentTitle(titlePart || segment);

    return {
      id,
      type: "ADD_TASK",
      rawSegment: segment,
      confidence: 0.94,
      entities: { temporal, priority, category, companyName, cui, name: company?.name, legalForm: company?.legalForm },
      actionPayload: {
        title,
        taskTitle: title,
        priority,
        category,
        task: {
          title,
          category,
          priority,
          dueDate: temporal ? temporal.description : undefined,
        },
      },
    };
  }

  // 4. Briefing & Operational Status: "fă-mi briefingul", "sinteza zilei", "ce am azi"
  if (/\b(?:briefing(?:ul)?|fa-mi briefingul|sinteza zilei|rezumat operational|ce am azi|ce am de facut|ce sarcini am)\b/.test(t)) {
    return {
      id,
      type: "BRIEFING",
      rawSegment: segment,
      confidence: 0.96,
      entities: { temporal },
      actionPayload: {
        title: "Briefing operațional",
      },
    };
  }

  // 5. Complete task: "bifează...", "am terminat..."
  if (/\b(?:bifeaza|marcheaza ca terminat|am terminat|gata cu)\b/.test(t)) {
    const q = segment.replace(/^(?:.*?\b(?:bifeaza|marcheaza ca terminat|am terminat|gata cu)\s*)/i, "").trim();
    return {
      id,
      type: "COMPLETE_TASK",
      rawSegment: segment,
      confidence: 0.9,
      entities: {},
      actionPayload: {
        title: q,
      },
    };
  }

  // 6. Hunter / Companies Scan: "caută companii", "scanează companii mari", "verifică legea 448", "cauta CUI ..."
  if (/\b(?:cauta companii|scaneaza companii|verifica companii|hunter|legea 448|dosar upa)\b/.test(t) || cui || (t.includes("cauta") && companyName)) {
    return {
      id,
      type: "SEARCH_HUNTER",
      rawSegment: segment,
      confidence: 0.93,
      entities: { companyName, cui, name: company?.name, legalForm: company?.legalForm },
      actionPayload: {
        cui,
        view: "hunter",
        hunterQuery: companyName || cui || "Companii >50 salariați",
      },
    };
  }

  // 6b. AP Research Intelligence V2.0 Voice Control (start, mode, progress, sources, pause, resume, cancel, confirmable extension)
  if (
    /\b(?:cerceteaza|cercetare|cercetarea|cercetarii|investigheaza|investigatia|instant research|standard research|deep research|extended research)\b/.test(t)
  ) {
    const profile: "instant" | "standard" | "deep" | "extended" =
      /\binstant\b/.test(t)
        ? "instant"
        : /\bdeep|aprofundat\b/.test(t)
          ? "deep"
          : /\bextended|extins\b/.test(t)
            ? "extended"
            : "standard";

    let command: "start" | "pause" | "resume" | "cancel" | "status" | "sources" | "set_mode" | "extend_resources" = "start";
    let requiresConfirmation = false;
    let objective = segment
      .replace(/^(?:.*?\b(?:porneste|incepe|creeaza|deschide|ruleaza)?\s*(?:o\s+)?(?:instant|standard|deep|extended)?\s*(?:research|cercetare|cercetarea|cerceteaza|investigheaza)\b(?:\s*(?:despre|pe|pentru|asupra))?\s*)/i, "")
      .trim();

    if (/\b(?:anuleaza|opreste|inchide)\s+(?:cercetarea|investigatia)\b/.test(t)) {
      command = "cancel";
      objective = "";
    } else if (/\b(?:suspenda|pune\s+pauza|pauza\s+la)\s+(?:cercetarea|investigatia|cercetare)\b/.test(t)) {
      command = "pause";
      objective = "";
    } else if (/\b(?:reia|continua|reporneste)\s+(?:cercetarea|investigatia)\b/.test(t)) {
      command = "resume";
      objective = "";
    } else if (/\b(?:ce\s+surse|arata\s+sursele|listeaza\s+sursele|sursele\s+cercetarii)\b/.test(t)) {
      command = "sources";
      objective = "";
    } else if (/\b(?:progres|stare|status|ce\s+ai\s+descoperit)\b/.test(t)) {
      command = "status";
      objective = "";
    } else if (/\b(?:extinde|mareste|suplimenteaza)\s+(?:resursele|bugetul|limitele)\b/.test(t)) {
      command = "extend_resources";
      requiresConfirmation = true;
    } else if (/\b(?:selecteaza|seteaza|treci\s+in|foloseste)\s+(?:modul\s+)?(?:instant|standard|deep|extended)\b/.test(t) && objective.length < 4) {
      command = "set_mode";
    }

    return {
      id,
      type: "RESEARCH_CONTROL",
      rawSegment: segment,
      confidence: 0.94,
      entities: { temporal, priority, category, companyName, cui },
      actionPayload: {
        title: objective || `Cercetare (${profile})`,
        query: objective || undefined,
        researchControl: {
          command,
          profile,
          objective: objective || undefined,
          requiresConfirmation,
        },
      },
    };
  }

  // 6c. AP Creative Intelligence V2.0 Voice Control (explore, blend, pause, resume, cancel, status, authorize)
  if (
    /\b(?:exploreaza\s+idei|genereaza\s+(?:idei|solutii\s+creative|concepte)|combina\s+concept(?:e|ele)|creativitat(?:e|ea)|explorarea\s+creativa|sesiunea\s+creativa|modulul\s+creativ|executia\s+creativa)\b/.test(
      t
    )
  ) {
    let command: "explore" | "blend" | "pause" | "resume" | "cancel" | "status" | "authorize" = "explore";
    let requiresConfirmation = false;
    let objective = segment
      .replace(
        /^(?:.*?\b(?:exploreaza\s+idei|genereaza\s+(?:idei|solutii\s+creative|concepte)|combina\s+concept(?:e|ele)|creativitate|explorare\s+creativa)\b(?:\s*(?:despre|pentru|la|cu))?\s*)/i,
        ""
      )
      .trim();

    if (/\b(?:anuleaza|opreste|inchide)\s+(?:explorarea\s+creativa|sesiunea\s+creativa|creativitatea)\b/.test(t)) {
      command = "cancel";
      objective = "";
    } else if (/\b(?:pauza|suspenda)\b.*\b(?:creativ(?:a|e|itat)|explorare)\b/.test(t)) {
      command = "pause";
      objective = "";
    } else if (/\b(?:reia|continua)\s+(?:sesiunea\s+creativa|explorarea\s+creativa)\b/.test(t)) {
      command = "resume";
      objective = "";
    } else if (/\b(?:autorizeaza|aproba)\s+(?:executia\s+creativa|l4|l5)\b/.test(t)) {
      command = "authorize";
      requiresConfirmation = true;
      objective = "";
    } else if (/\b(?:stare|status|progres)\b.*\bcreativ/.test(t)) {
      command = "status";
      objective = "";
    } else if (/\bcombina\s+concept/.test(t)) {
      command = "blend";
    }

    return {
      id,
      type: "CREATIVE_CONTROL",
      rawSegment: segment,
      confidence: 0.93,
      entities: { temporal, priority, category },
      actionPayload: {
        title: objective || "Explorare creativă AP Creative V2.0",
        query: objective || undefined,
        creativeControl: {
          command,
          objective: objective || undefined,
          autonomyLevel: command === "authorize" ? "L4" : "L2",
          requiresConfirmation,
        },
      },
    };
  }

  // 7. Navigation: "deschide sarcini", "mergi la rutine", "arată istoricul", "deschide secțiunea de memento-uri"
  if (/\b(?:deschide|mergi la|arata|arată|navigheaza la|sectiunea de)\s+(?:sectiunea\s+de\s+)?(sarcini|taskuri|rutine|memento(?:-uri)?|mementouri|hunter|chat|istoric|memorie|biblioteca|comenzi|nlp|intalniri(?:le)?|de urmarit|oferte(?:le)?|licitatii(?:le)?)\b/.test(t)) {
    const viewMatch = /\b(sarcini|taskuri|rutine|memento(?:-uri)?|mementouri|hunter|chat|istoric|memorie|biblioteca|comenzi|nlp|intalniri(?:le)?|de urmarit|oferte(?:le)?|licitatii(?:le)?)\b/.exec(t);
    const rawWord = viewMatch ? viewMatch[1] : "chat";
    let targetView = "chat";
    if (rawWord === "sarcini" || rawWord === "taskuri") targetView = "tasks";
    else if (rawWord === "rutine" || rawWord?.startsWith("memento")) targetView = "routines";
    else if (rawWord === "hunter") targetView = "hunter";
    else if (rawWord?.startsWith("intalniri")) targetView = "meetings";
    else if (rawWord?.startsWith("oferte")) targetView = "offers";
    else if (rawWord?.startsWith("licitatii")) targetView = "tenders";
    else if (rawWord === "de urmarit") targetView = "followups";
    else if (rawWord === "comenzi") targetView = "custom_commands";
    else if (rawWord === "nlp") targetView = "voice_nlp";
    else if (rawWord === "istoric") targetView = "history";
    else if (rawWord === "memorie") targetView = "memory";
    else if (rawWord === "biblioteca") targetView = "library";

    return {
      id,
      type: "NAVIGATE_VIEW",
      rawSegment: segment,
      confidence: 0.95,
      entities: { targetView },
      actionPayload: {
        view: targetView,
      },
    };
  }

  // Default: General Conversation or delegable prompt
  return {
    id,
    type: "GENERAL_CONVERSATION",
    rawSegment: segment,
    confidence: 0.85,
    entities: { temporal, priority, category, companyName, cui },
    actionPayload: {
      prompt: segment,
    },
  };
}

/**
 * Synthesizes a fluent, natural Romanian spoken voice response combining all parsed intents.
 */
export function synthesizeNaturalSpokenResponse(
  intents: ParsedVoiceIntent[],
  ctx: {
    tasks?: Task[];
    reminders?: Reminder[];
    routines?: Routine[];
    calendarEvents?: any[];
    now?: Date;
    taskCount?: number;
    reminderCount?: number;
    briefingRequested?: boolean;
    hunterSearchRequested?: boolean;
  } = {}
): {
  naturalSpokenResponse: string;
  executionPlanSummary: string;
  toString: () => string;
  includes: (substr: string) => boolean;
  toLowerCase: () => string;
} {
  if (!intents || intents.length === 0) {
    const fallback = "Te ascult. Cum te pot ajuta acum?";
    return {
      naturalSpokenResponse: fallback,
      executionPlanSummary: "Nicio acțiune detectată.",
      toString: () => fallback,
      includes: (s: string) => fallback.includes(s),
      toLowerCase: () => fallback.toLowerCase(),
    };
  }

  const naturalParts: string[] = [];
  const planParts: string[] = [];

  for (const intent of intents) {
    switch (intent.type) {
      case "ADD_TASK": {
        const task = intent.actionPayload.task;
        const taskTitle = task?.title || intent.actionPayload.title || intent.actionPayload.taskTitle || "sarcină";
        const pDesc =
          (task?.priority || intent.actionPayload.priority) === "ridicată"
            ? "urgentă"
            : (task?.priority || intent.actionPayload.priority) === "scăzută"
            ? "cu prioritate redusă"
            : "";
        naturalParts.push(
          `Am notat sarcina ${pDesc ? `${pDesc} ` : ""}„${taskTitle}” în lista de lucru.`
        );
        planParts.push(`✓ Sarcină adăugată: ${taskTitle} [${task?.priority || intent.actionPayload.priority || "medie"}]`);
        break;
      }
      case "ADD_REMINDER": {
        const rem = intent.actionPayload.reminder;
        const remTitle = rem?.title || intent.actionPayload.title || intent.actionPayload.reminderTitle || "memento";
        const timeDesc = intent.entities?.temporal?.description || "programat";
        naturalParts.push(`Am setat memento-ul „${remTitle}” pentru ${timeDesc}.`);
        planParts.push(`✓ Memento programat: ${remTitle} (${rem?.remindAt || intent.actionPayload.remindAt})`);
        break;
      }
      case "CREATE_CALENDAR_EVENT": {
        const cal = intent.actionPayload.calendarEvent;
        const calTitle = cal?.title || intent.actionPayload.title || "Eveniment";
        const timeDesc = intent.entities?.temporal?.description || "în calendar";
        naturalParts.push(`Am programat în calendar evenimentul „${calTitle}” pentru ${timeDesc}.`);
        planParts.push(`✓ Eveniment calendar adăugat: ${calTitle} (${cal?.startIso || intent.actionPayload.startIso})`);
        break;
      }
      case "EDIT_CALENDAR_EVENT": {
        const q = intent.actionPayload.query || intent.actionPayload.title || "Eveniment";
        const timeDesc = intent.entities?.temporal?.description || "noua dată";
        naturalParts.push(`Am reprogramat în calendar evenimentul „${q}” pentru ${timeDesc}.`);
        planParts.push(`✓ Eveniment calendar modificat: ${q}`);
        break;
      }
      case "READ_CALENDAR_EVENTS": {
        const events = ctx.calendarEvents || [];
        if (events.length === 0) {
          naturalParts.push("Nu ai evenimente programate în calendar.");
        } else {
          const todayIso = (ctx.now || new Date()).toISOString().slice(0, 10);
          const todays = events.filter((e: any) => String(e.startIso || e.start || "").startsWith(todayIso));
          const list = (todays.length > 0 ? todays : events)
            .slice(0, 4)
            .map((e: any) => `„${e.title}” la ${String(e.startIso || e.start || "").replace("T", " ") || "fără oră"}`)
            .join(", ");
          naturalParts.push(`Programul tău cuprinde: ${list}.`);
        }
        planParts.push("✓ Evenimente din calendar consultate");
        break;
      }
      case "EDIT_REMINDER": {
        const q = intent.actionPayload.query || intent.actionPayload.title || "Memento";
        const timeDesc = intent.entities?.temporal?.description || "noua oră";
        naturalParts.push(`Am reprogramat mementoul „${q}” pentru ${timeDesc}.`);
        planParts.push(`✓ Memento reprogramat: ${q} (${intent.actionPayload.remindAt})`);
        break;
      }
      case "READ_REMINDERS": {
        const active = (ctx.reminders || []).filter((r) => r.active && !r.fired);
        if (active.length === 0) {
          naturalParts.push("Nu ai mementouri active programate.");
        } else {
          const list = active
            .slice(0, 3)
            .map((r) => `„${r.title}” la ${r.remindAt.replace("T", " ")}`)
            .join(", ");
          naturalParts.push(`Ai următoarele mementouri active: ${list}.`);
        }
        planParts.push("✓ Mementouri consultate");
        break;
      }
      case "BRIEFING": {
        const briefing = generateOperationalBriefing({
          tasks: ctx.tasks || [],
          reminders: ctx.reminders || [],
          routines: ctx.routines || [],
          now: ctx.now,
        });
        naturalParts.push(briefing);
        planParts.push("✓ Briefing operațional generat și vocalizat");
        break;
      }
      case "SEARCH_HUNTER": {
        naturalParts.push(
          `Deschid modulul AP Hunter pentru scanarea companiilor ${intent.entities?.companyName ? `pentru ${intent.entities.companyName}` : "eligibile Legea 448"}.`
        );
        planParts.push(`✓ Deschidere AP Hunter: ${intent.actionPayload.hunterQuery || intent.actionPayload.cui}`);
        break;
      }
      case "RESEARCH_CONTROL": {
        const rc = intent.actionPayload.researchControl;
        if (rc?.command === "cancel") {
          naturalParts.push("Anulez cercetarea activă și salvez ultimul punct de control.");
          planParts.push("✓ AP Research: anulare cercetare");
        } else if (rc?.command === "pause") {
          naturalParts.push("Suspend cercetarea activă cu salvarea stării curente.");
          planParts.push("✓ AP Research: pauză cu checkpoint");
        } else if (rc?.command === "resume") {
          naturalParts.push("Reiau cercetarea din ultimul checkpoint valid.");
          planParts.push("✓ AP Research: reluare din checkpoint");
        } else if (rc?.command === "sources") {
          naturalParts.push("Listez sursele și starea de carantină din cercetarea curentă.");
          planParts.push("✓ AP Research: interogare surse");
        } else if (rc?.command === "status") {
          naturalParts.push("Verific progresul, verdictul și limitele cercetării curente.");
          planParts.push("✓ AP Research: verificare progres");
        } else if (rc?.command === "extend_resources") {
          naturalParts.push("Extinderea resurselor cercetării necesită confirmarea ta explicită în consolă.");
          planParts.push("⏳ AP Research: extindere resurse (necesită confirmare)");
        } else if (rc?.command === "set_mode") {
          naturalParts.push(`Selectez profilul de cercetare ${rc.profile || "standard"} (buget 0 EUR).`);
          planParts.push(`✓ AP Research: profil ${rc.profile || "standard"}`);
        } else {
          naturalParts.push(
            `Inițiez cercetarea în modul ${rc?.profile || "standard"}${rc?.objective ? ` pentru „${rc.objective}”` : ""} cu contract de obiectiv și buget 0 EUR.`
          );
          planParts.push(`✓ AP Research (${rc?.profile || "standard"}): ${rc?.objective || "cercetare nouă"}`);
        }
        break;
      }
      case "CREATIVE_CONTROL": {
        const cc = intent.actionPayload.creativeControl;
        if (cc?.command === "cancel") {
          naturalParts.push("Anulez explorarea creativă și salvez starea de audit.");
          planParts.push("✓ AP Creative: anulare sesiune");
        } else if (cc?.command === "pause") {
          naturalParts.push("Suspend explorarea creativă cu checkpoint salvat.");
          planParts.push("✓ AP Creative: pauză cu checkpoint");
        } else if (cc?.command === "resume") {
          naturalParts.push("Reiau explorarea creativă din ultimul checkpoint validat.");
          planParts.push("✓ AP Creative: reluare din checkpoint");
        } else if (cc?.command === "authorize") {
          naturalParts.push("Autorizarea execuției externe L4 necesită confirmarea ta explicită prin Gateway-ul Uman.");
          planParts.push("⏳ AP Creative: autorizare L4 (necesită confirmare umană)");
        } else if (cc?.command === "status") {
          naturalParts.push("Verific starea, fezabilitatea și bugetul 0 EUR al ultimei sesiuni creative.");
          planParts.push("✓ AP Creative: verificare stare");
        } else if (cc?.command === "blend") {
          naturalParts.push(
            `Combin conceptele disponibile${cc?.objective ? ` pentru „${cc.objective}”` : ""} în modul implicit L2 (0 EUR).`
          );
          planParts.push("✓ AP Creative: combinare conceptuală");
        } else {
          naturalParts.push(
            `Generez direcții creative diverse${cc?.objective ? ` pentru „${cc.objective}”` : ""} cu verificare independentă și buget 0 EUR.`
          );
          planParts.push(`✓ AP Creative (L2, 0 EUR): ${cc?.objective || "explorare nouă"}`);
        }
        break;
      }
      case "NAVIGATE_VIEW": {
        naturalParts.push(`Comut pe ecranul ${intent.actionPayload.view}.`);
        planParts.push(`✓ Navigare ecran: ${intent.actionPayload.view}`);
        break;
      }
      case "TRIGGER_CUSTOM_COMMAND": {
        if (intent.actionPayload.speakText) {
          naturalParts.push(intent.actionPayload.speakText);
        } else {
          naturalParts.push(`Am executat comanda personalizată „${intent.actionPayload.title}”.`);
        }
        planParts.push(`✓ Comandă personalizată executată: ${intent.actionPayload.title}`);
        break;
      }
      case "COMPLETE_TASK": {
        naturalParts.push(`Bifez sarcina „${intent.actionPayload.title}”.`);
        planParts.push(`✓ Sarcină finalizată: ${intent.actionPayload.title}`);
        break;
      }
      case "GENERAL_CONVERSATION": {
        planParts.push(`→ Delegare conversațională către agent: ${intent.actionPayload.prompt}`);
        break;
      }
    }
  }

  const naturalSpokenResponse = naturalParts.length > 0 ? naturalParts.join(" ") : "Am preluat instrucțiunea ta.";
  const executionPlanSummary = planParts.join("\n");

  return {
    naturalSpokenResponse,
    executionPlanSummary,
    toString: () => naturalSpokenResponse,
    includes: (substr: string) => naturalSpokenResponse.includes(substr),
    toLowerCase: () => naturalSpokenResponse.toLowerCase(),
  };
}

/**
 * Main entry point: analyzes complex speech transcripts with NLP intent parsing,
 * entity extraction, and multi-intent plan generation.
 */
export function analyzeComplexVoiceCommand(
  transcript: string,
  ctx: {
    tasks?: Task[];
    reminders?: Reminder[];
    calendarEvents?: any[];
    routines?: Routine[];
    customCommands?: CustomVoiceCommand[];
    now?: Date;
  } = {}
): ComplexVoiceCommandAnalysis {
  const segments = segmentCompoundSpeech(transcript);
  const now = ctx.now || new Date();
  const customCommands = ctx.customCommands || [];

  const intents: ParsedVoiceIntent[] = segments.map((seg) =>
    parseIntentFromSegment(seg, now, customCommands)
  );

  const suggestedActions: AgentAction[] = [];

  for (const intent of intents) {
    if (intent.type === "ADD_TASK" && intent.actionPayload.task) {
      const act: AgentAction = {
        type: "add_task",
        title: intent.actionPayload.task.title,
        category: intent.actionPayload.task.category,
        priority: intent.actionPayload.task.priority,
        dueDate: intent.actionPayload.task.dueDate,
      };
      (act as any).payload = {
        taskTitle: intent.actionPayload.task.title,
        category: intent.actionPayload.task.category,
        priority: intent.actionPayload.task.priority,
        dueDate: intent.actionPayload.task.dueDate,
      };
      suggestedActions.push(act);
    } else if (intent.type === "ADD_REMINDER" && intent.actionPayload.reminder) {
      const act: AgentAction = {
        type: "add_reminder",
        title: intent.actionPayload.reminder.title,
        remindAt: intent.actionPayload.reminder.remindAt,
        repeat: intent.actionPayload.reminder.repeat || "once",
      };
      (act as any).payload = {
        reminderTitle: intent.actionPayload.reminder.title,
        remindAt: intent.actionPayload.reminder.remindAt,
        repeat: intent.actionPayload.reminder.repeat || "once",
      };
      suggestedActions.push(act);
    } else if (intent.type === "CREATE_CALENDAR_EVENT" && intent.actionPayload.calendarEvent) {
      const act: AgentAction = {
        type: "create_calendar_event",
        title: intent.actionPayload.calendarEvent.title,
        startIso: intent.actionPayload.calendarEvent.startIso,
        endIso: intent.actionPayload.calendarEvent.endIso,
      };
      (act as any).payload = {
        title: intent.actionPayload.calendarEvent.title,
        startIso: intent.actionPayload.calendarEvent.startIso,
        endIso: intent.actionPayload.calendarEvent.endIso,
      };
      suggestedActions.push(act);
    } else if (intent.type === "EDIT_CALENDAR_EVENT") {
      const act: AgentAction = {
        type: "edit_calendar_event",
        title: intent.actionPayload.query || intent.actionPayload.title,
        query: intent.actionPayload.query || intent.actionPayload.title,
        startIso: intent.actionPayload.startIso,
        endIso: intent.actionPayload.endIso,
      };
      suggestedActions.push(act);
    } else if (intent.type === "READ_CALENDAR_EVENTS") {
      suggestedActions.push({
        type: "read_calendar_events",
      });
    } else if (intent.type === "EDIT_REMINDER") {
      const act: AgentAction = {
        type: "edit_reminder",
        title: intent.actionPayload.query || intent.actionPayload.title,
        query: intent.actionPayload.query || intent.actionPayload.title,
        remindAt: intent.actionPayload.remindAt,
      };
      suggestedActions.push(act);
    } else if (intent.type === "READ_REMINDERS") {
      suggestedActions.push({
        type: "read_reminders",
      });
    } else if (intent.type === "COMPLETE_TASK" && intent.actionPayload.title) {
      suggestedActions.push({
        type: "complete_task",
        title: intent.actionPayload.title,
      });
    }
  }

  const { naturalSpokenResponse, executionPlanSummary } = synthesizeNaturalSpokenResponse(intents, {
    tasks: ctx.tasks || [],
    reminders: ctx.reminders || [],
    routines: ctx.routines || [],
    calendarEvents: ctx.calendarEvents || [],
    now,
  });

  const avgConfidence =
    intents.length > 0
      ? intents.reduce((acc, i) => acc + i.confidence, 0) / intents.length
      : 0.9;

  return {
    originalTranscript: transcript,
    rawUtterance: transcript,
    isCompound: intents.length > 1,
    segmentsCount: intents.length,
    intents,
    overallConfidence: Number(avgConfidence.toFixed(2)),
    naturalSpokenResponse,
    suggestedActions,
    executionPlanSummary,
  };
}
