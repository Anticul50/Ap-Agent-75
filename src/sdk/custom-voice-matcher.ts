import type {
  CustomVoiceCommand,
  CustomVoiceCommandAction,
  VoiceTriggerMatchType,
} from "../lib/custom-voice-commands";

/**
 * Normalizes text for reliable matching across Romanian diacritics,
 * capitalization, and trailing speech punctuation.
 */
export function foldVoiceInput(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.,!?;:()"-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface MatchEvaluation {
  matched: boolean;
  matchedPhrase?: string;
  matchType?: VoiceTriggerMatchType;
  extractedParam?: string;
}

/**
 * Evaluates whether a candidate trigger phrase matches the voice input text.
 */
export function evaluatePhraseMatch(
  inputText: string,
  triggerPhrase: string,
  matchType: VoiceTriggerMatchType
): MatchEvaluation {
  const foldedInput = foldVoiceInput(inputText);
  const foldedTrigger = foldVoiceInput(triggerPhrase);

  if (!foldedInput || !foldedTrigger) {
    return { matched: false };
  }

  // 1. Parameter extraction check (e.g. trigger contains "$1")
  if (foldedTrigger.includes("$1")) {
    const parts = foldedTrigger.split("$1").map((p) => p.trim());
    const prefix = parts[0] || "";
    const suffix = parts[1] || "";

    if (foldedInput.startsWith(prefix) && (!suffix || foldedInput.endsWith(suffix))) {
      const startIndex = prefix.length;
      const endIndex = suffix ? foldedInput.lastIndexOf(suffix) : foldedInput.length;
      if (endIndex > startIndex) {
        const extracted = foldedInput.slice(startIndex, endIndex).trim();
        if (extracted) {
          return {
            matched: true,
            matchedPhrase: triggerPhrase,
            matchType,
            extractedParam: extracted,
          };
        }
      }
    }
  }

  // 2. Regular Expression matching
  if (matchType === "regex") {
    try {
      const reg = new RegExp(triggerPhrase, "i");
      const match = reg.exec(inputText) || reg.exec(foldedInput);
      if (match) {
        return {
          matched: true,
          matchedPhrase: triggerPhrase,
          matchType: "regex",
          extractedParam: match[1] || match[0],
        };
      }
    } catch {
      // Fallback to exact if invalid regex
    }
  }

  // 3. Exact matching
  if (matchType === "exact") {
    if (foldedInput === foldedTrigger) {
      return {
        matched: true,
        matchedPhrase: triggerPhrase,
        matchType: "exact",
      };
    }
  }

  // 4. Contains matching (default)
  if (matchType === "contains" || !matchType) {
    // Word boundary or substring matching
    if (foldedInput.includes(foldedTrigger)) {
      return {
        matched: true,
        matchedPhrase: triggerPhrase,
        matchType: "contains",
      };
    }
  }

  return { matched: false };
}

export interface CustomVoiceMatchResult {
  command: CustomVoiceCommand;
  matchedPhrase: string;
  matchType: VoiceTriggerMatchType;
  extractedParam?: string;
  resolvedAction: CustomVoiceCommandAction;
}

/**
 * Applies extracted parameters to action payload fields ($1 replacement).
 */
export function resolveActionPayload(
  action: CustomVoiceCommandAction,
  extractedParam?: string
): CustomVoiceCommandAction {
  if (!extractedParam) return action;

  const replaceVar = (text?: string): string | undefined => {
    if (!text) return text;
    return text.replace(/\$1/g, extractedParam);
  };

  return {
    type: action.type,
    payload: {
      ...action.payload,
      speakText: replaceVar(action.payload.speakText),
      prompt: replaceVar(action.payload.prompt),
      taskTitle: replaceVar(action.payload.taskTitle),
      reminderTitle: replaceVar(action.payload.reminderTitle),
    },
  };
}

/**
 * Searches active custom voice commands and returns the best matching command.
 */
export function findMatchingCustomVoiceCommand(
  inputText: string,
  commands: CustomVoiceCommand[]
): CustomVoiceMatchResult | null {
  if (!inputText || !Array.isArray(commands)) return null;

  for (const cmd of commands) {
    if (!cmd.active) continue;

    // Check primary trigger phrase first
    const primaryEval = evaluatePhraseMatch(inputText, cmd.triggerPhrase, cmd.matchType);
    if (primaryEval.matched) {
      return {
        command: cmd,
        matchedPhrase: primaryEval.matchedPhrase || cmd.triggerPhrase,
        matchType: primaryEval.matchType || cmd.matchType,
        extractedParam: primaryEval.extractedParam,
        resolvedAction: resolveActionPayload(cmd.action, primaryEval.extractedParam),
      };
    }

    // Check aliases
    if (Array.isArray(cmd.aliases)) {
      for (const alias of cmd.aliases) {
        const aliasEval = evaluatePhraseMatch(inputText, alias, cmd.matchType);
        if (aliasEval.matched) {
          return {
            command: cmd,
            matchedPhrase: aliasEval.matchedPhrase || alias,
            matchType: aliasEval.matchType || cmd.matchType,
            extractedParam: aliasEval.extractedParam,
            resolvedAction: resolveActionPayload(cmd.action, aliasEval.extractedParam),
          };
        }
      }
    }
  }

  return null;
}

export interface DiagnosticSimulationResult {
  input: string;
  foldedInput: string;
  matchResult: CustomVoiceMatchResult | null;
  allEvaluations: Array<{
    commandId: string;
    commandTitle: string;
    triggerPhrase: string;
    matched: boolean;
    reason: string;
  }>;
}

/**
 * Diagnostic tool for testing voice commands interactively in the UI simulator.
 */
export function simulateVoiceCommandMatch(
  input: string,
  commands: CustomVoiceCommand[]
): DiagnosticSimulationResult {
  const folded = foldVoiceInput(input);
  const matchResult = findMatchingCustomVoiceCommand(input, commands);

  const allEvaluations = commands.map((cmd) => {
    if (!cmd.active) {
      return {
        commandId: cmd.id,
        commandTitle: cmd.title,
        triggerPhrase: cmd.triggerPhrase,
        matched: false,
        reason: "Comanda este dezactivată.",
      };
    }

    const primary = evaluatePhraseMatch(input, cmd.triggerPhrase, cmd.matchType);
    if (primary.matched) {
      return {
        commandId: cmd.id,
        commandTitle: cmd.title,
        triggerPhrase: cmd.triggerPhrase,
        matched: true,
        reason: `Potrivire pe declanșatorul principal (${cmd.matchType}).`,
      };
    }

    for (const alias of cmd.aliases || []) {
      const aEval = evaluatePhraseMatch(input, alias, cmd.matchType);
      if (aEval.matched) {
        return {
          commandId: cmd.id,
          commandTitle: cmd.title,
          triggerPhrase: alias,
          matched: true,
          reason: `Potrivire pe aliasul „${alias}” (${cmd.matchType}).`,
        };
      }
    }

    return {
      commandId: cmd.id,
      commandTitle: cmd.title,
      triggerPhrase: cmd.triggerPhrase,
      matched: false,
      reason: `Textul nu se potrivește cu declanșatorul conform regulii ${cmd.matchType}.`,
    };
  });

  return {
    input,
    foldedInput: folded,
    matchResult,
    allEvaluations,
  };
}
