/**
 * AP AGENT — AP ROMANIAN VOICE BENCHMARK ENGINE (APS-ROMANIAN-BENCHMARK-023)
 *
 * Implements the TypeScript Romanian Speech Intelligence & Personal Adaptation Engine
 * matching `com.accesspower.aura.benchmark`:
 * - `APRomanianVoiceBenchmark` (RVB-02..RVB-05, RVB-12, RVB-18, RVB-19) — NFC + ș/ț normalization,
 *   Levenshtein backtrace (S/D/I), WER, CER, diacritics-insensitive WER, entity recognition rate,
 *   p50/p95 latency, RTF, and Cost Guard cost aggregation.
 * - `APRomanianCorpusRegistry` & `AP_ROMANIAN_SEED_CORPUS` (RVB-01, RVB-09, RVB-11, RVB-13, RVB-14, RVB-15, RVB-16) —
 *   strict separation of `EVALUATION` vs `ADAPTATION` corpora with provenance, license, consent & SHA-256 tracking.
 * - `APPersonalSpeechAdapter` (RVB-10) — single-pass non-cascading personal dictionary with confirmation
 *   threshold (`>= 3`), explicit approval gate, original transcript preservation & sensitive command protection.
 * - `APRomanianTtsEvaluation` (RVB-06..RVB-08) — 8-criterion individual subjective sheet for Piper Mihai
 *   explicitly distinguished from multi-listener validated MOS scores.
 * - `selectOptimalVoiceConfiguration` (RVB-20) — fail-closed configuration selector rejecting candidates
 *   that violate Cost Guard (`0 EUR` default / max `6 EUR`), privacy, accessibility, or RAM constraints.
 *
 * Honesty & Scope Guarantees:
 * - Kotlin modules under `apps/android/app/src/main/java/com/accesspower/aura/benchmark/` are NOT
 *   compiled in this Linux/Node web container.
 * - Zero audio files or Samsung hardware measurements exist yet (`plannedExamples: 1500, recordedExamples: 0`).
 * - Never fabricates WER/CER/MOS/RTF benchmarks or auto-switches to paid cloud models.
 */

import { COST_GUARD_SPEC } from "./cost-guard-bridge";

export type APRomanianTestCategory =
  | "GENERAL_CONVERSATION"
  | "PROFESSIONAL_VOCABULARY"
  | "ACCESSIBILITY"
  | "BUSINESS"
  | "LEGAL"
  | "TECHNOLOGY"
  | "PROPER_NAMES"
  | "NUMBERS"
  | "DATES"
  | "ABBREVIATIONS"
  | "REGIONAL_ACCENTS"
  | "SPONTANEOUS_SPEECH"
  | "VOICE_COMMANDS"
  | "BACKGROUND_NOISE"
  | "CONTINUOUS_CONVERSATION";

export type APRomanianCorpusSplit = "EVALUATION" | "ADAPTATION";

export interface APRomanianBenchmarkComponent {
  id: string;
  name: string;
  domain: string;
  implementedIn: "TS+KOTLIN" | "TS_SPEC_AND_ENGINE";
}

export const AP_ROMANIAN_BENCHMARK_20_COMPONENTS: readonly APRomanianBenchmarkComponent[] = [
  { id: "RVB-01", name: "AP Romanian Corpus", domain: "Corpus & Provenance", implementedIn: "TS+KOTLIN" },
  { id: "RVB-02", name: "AP Speech Recognition Benchmark", domain: "STT Evaluation", implementedIn: "TS+KOTLIN" },
  { id: "RVB-03", name: "AP Word Error Rate", domain: "WER Backtrace (S/D/I)", implementedIn: "TS+KOTLIN" },
  { id: "RVB-04", name: "AP Character Error Rate", domain: "Unicode Codepoint CER", implementedIn: "TS+KOTLIN" },
  { id: "RVB-05", name: "AP Diacritics Intelligence", domain: "ă/â/î/ș/ț Normalization", implementedIn: "TS+KOTLIN" },
  { id: "RVB-06", name: "AP Romanian Phonetic Evaluation", domain: "Phonetic Coverage", implementedIn: "TS_SPEC_AND_ENGINE" },
  { id: "RVB-07", name: "AP Pronunciation Benchmark", domain: "Proper Names & Acronyms", implementedIn: "TS_SPEC_AND_ENGINE" },
  { id: "RVB-08", name: "AP Speech Naturalness", domain: "Piper Mihai Individual Sheet", implementedIn: "TS_SPEC_AND_ENGINE" },
  { id: "RVB-09", name: "AP Regional Accent Evaluation", domain: "Dialect Robustness", implementedIn: "TS_SPEC_AND_ENGINE" },
  { id: "RVB-10", name: "AP Personal Speech Adaptation", domain: "Lexical Dictionary (No Training)", implementedIn: "TS+KOTLIN" },
  { id: "RVB-11", name: "AP Professional Vocabulary", domain: "Access Power & Legal Terms", implementedIn: "TS+KOTLIN" },
  { id: "RVB-12", name: "AP Named Entity Recognition", domain: "Entity Boundary Matching", implementedIn: "TS+KOTLIN" },
  { id: "RVB-13", name: "AP Numerical Intelligence", domain: "Numbers, Dates & Currency", implementedIn: "TS+KOTLIN" },
  { id: "RVB-14", name: "AP Conversational Context", domain: "Spontaneous Self-Correction", implementedIn: "TS_SPEC_AND_ENGINE" },
  { id: "RVB-15", name: "AP Noise Resilience", domain: "None vs GTCRN vs DPDFNet", implementedIn: "TS_SPEC_AND_ENGINE" },
  { id: "RVB-16", name: "AP Continuous Conversation", domain: "Long-Session Dialogue", implementedIn: "TS_SPEC_AND_ENGINE" },
  { id: "RVB-17", name: "AP Barge-In Benchmark", domain: "Interrupt Accuracy & Latency", implementedIn: "TS_SPEC_AND_ENGINE" },
  { id: "RVB-18", name: "AP Voice Latency Evaluation", domain: "p50 / p95 / RTF", implementedIn: "TS+KOTLIN" },
  { id: "RVB-19", name: "AP Local–Cloud Comparison", domain: "Whisper Local vs Groq V3 Turbo", implementedIn: "TS+KOTLIN" },
  { id: "RVB-20", name: "AP Voice Configuration Selector", domain: "Policy-Gated Selection", implementedIn: "TS_SPEC_AND_ENGINE" },
];

export const AP_ROMANIAN_BENCHMARK_ARTIFACTS = {
  benchmarkKotlin: "apps/android/app/src/main/java/com/accesspower/aura/benchmark/APRomanianVoiceBenchmark.kt",
  seedCorpusKotlin: "apps/android/app/src/main/java/com/accesspower/aura/benchmark/APRomanianSeedCorpus.kt",
  personalAdapterKotlin: "apps/android/app/src/main/java/com/accesspower/aura/benchmark/APPersonalSpeechAdapter.kt",
  proguardRules: "apps/android/app/proguard-rules.pro",
  tsBenchmarkEngine: "src/lib/romanian-voice-benchmark.ts",
} as const;

export interface APRomanianTestCase {
  id: string;
  referenceText: string;
  audioPath?: string | null;
  category: APRomanianTestCategory;
  expectedEntities?: readonly string[];
  speakerId?: string | null;
  noiseLevel?: "QUIET" | "MODERATE" | "HIGH" | "ECHO" | null;
  durationSeconds?: number | null;
  split?: APRomanianCorpusSplit;
  provenance?: string | null;
  license?: string | null;
  consentRecorded?: boolean;
  audioSha256?: string | null;
}

export interface APEditDistanceResult {
  substitutions: number;
  deletions: number;
  insertions: number;
  referenceLength: number;
  totalErrors: number;
  errorRate: number | null;
}

export interface APRomanianVoiceResult {
  testId: string;
  provider: string;
  modelId: string;
  referenceText: string;
  recognizedText: string;
  wordErrors: APEditDistanceResult;
  characterErrors: APEditDistanceResult;
  diacriticsInsensitiveErrors: APEditDistanceResult;
  expectedEntities: number;
  recognizedEntities: number;
  processingTimeMs: number;
  audioDurationSeconds: number | null;
  estimatedCostEUR: number | null;
  localProcessing: boolean;
}

export interface APRomanianBenchmarkReport {
  provider: string;
  modelId: string;
  completedTests: number;
  wordErrorRate: number | null;
  characterErrorRate: number | null;
  diacriticsInsensitiveWER: number | null;
  entityRecognitionRate: number | null;
  averageProcessingTimeMs: number | null;
  medianProcessingTimeMs: number | null;
  p95ProcessingTimeMs: number | null;
  realTimeFactor: number | null;
  totalEstimatedCostEUR: number | null;
  results: APRomanianVoiceResult[];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function computePercentile(sortedAsc: readonly number[], p: number): number {
  const index = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil(sortedAsc.length * p) - 1));
  return sortedAsc[index]!;
}

export class APRomanianVoiceBenchmark {
  normalizeRomanian(text: string, preserveDiacritics = true): string {
    let normalized = text
      .normalize("NFC")
      .replace(/ş/g, "ș")
      .replace(/Ş/g, "Ș")
      .replace(/ţ/g, "ț")
      .replace(/Ţ/g, "Ț")
      .toLocaleLowerCase("ro-RO");

    if (!preserveDiacritics) {
      normalized = normalized.normalize("NFD").replace(/\p{M}+/gu, "");
    }

    return normalized
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private words(text: string): string[] {
    if (!text) return [];
    return text.split(" ").filter((w) => w.length > 0);
  }

  private characters(text: string): string[] {
    return Array.from(text);
  }

  editDistance(reference: readonly string[], hypothesis: readonly string[]): APEditDistanceResult {
    const n = reference.length;
    const m = hypothesis.length;
    if (n > 4096 || m > 4096) {
      throw new Error("Segment prea lung pentru benchmark (maxim 4096 elemente).");
    }

    const matrix: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = 0; i <= n; i++) matrix[i]![0] = i;
    for (let j = 0; j <= m; j++) matrix[0]![j] = j;

    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        const substitutionCost = reference[i - 1] === hypothesis[j - 1] ? 0 : 1;
        matrix[i]![j] = Math.min(
          matrix[i - 1]![j]! + 1,
          matrix[i]![j - 1]! + 1,
          matrix[i - 1]![j - 1]! + substitutionCost
        );
      }
    }

    let i = n;
    let j = m;
    let substitutions = 0;
    let deletions = 0;
    let insertions = 0;

    while (i > 0 || j > 0) {
      if (
        i > 0 &&
        j > 0 &&
        reference[i - 1] === hypothesis[j - 1] &&
        matrix[i]![j] === matrix[i - 1]![j - 1]
      ) {
        i -= 1;
        j -= 1;
      } else if (i > 0 && j > 0 && matrix[i]![j] === matrix[i - 1]![j - 1]! + 1) {
        substitutions += 1;
        i -= 1;
        j -= 1;
      } else if (i > 0 && matrix[i]![j] === matrix[i - 1]![j]! + 1) {
        deletions += 1;
        i -= 1;
      } else {
        if (j <= 0) throw new Error("Backtrace editDistance invalid.");
        insertions += 1;
        j -= 1;
      }
    }

    const totalErrors = substitutions + deletions + insertions;
    return {
      substitutions,
      deletions,
      insertions,
      referenceLength: n,
      totalErrors,
      errorRate: n > 0 ? totalErrors / n : null,
    };
  }

  evaluate(params: {
    testCase: APRomanianTestCase;
    recognizedText: string;
    provider: string;
    modelId: string;
    processingTimeMs: number;
    estimatedCostEUR: number | null;
    localProcessing: boolean;
  }): APRomanianVoiceResult {
    const {
      testCase,
      recognizedText,
      provider,
      modelId,
      processingTimeMs,
      estimatedCostEUR,
      localProcessing,
    } = params;

    if (!Number.isFinite(processingTimeMs) || processingTimeMs < 0) {
      throw new Error("processingTimeMs nu poate fi negativ.");
    }
    if (estimatedCostEUR !== null && (!Number.isFinite(estimatedCostEUR) || estimatedCostEUR < 0)) {
      throw new Error("estimatedCostEUR invalid.");
    }
    if (localProcessing && estimatedCostEUR !== null && estimatedCostEUR > 0) {
      throw new Error("Procesarea locală trebuie să aibă cost API zero.");
    }

    const reference = this.normalizeRomanian(testCase.referenceText, true);
    const hypothesis = this.normalizeRomanian(recognizedText, true);
    if (!reference) {
      throw new Error("Textul de referință normalizat nu poate fi gol.");
    }

    const wordErrors = this.editDistance(this.words(reference), this.words(hypothesis));
    const characterErrors = this.editDistance(
      this.characters(reference),
      this.characters(hypothesis)
    );
    const diacriticsInsensitiveErrors = this.editDistance(
      this.words(this.normalizeRomanian(testCase.referenceText, false)),
      this.words(this.normalizeRomanian(recognizedText, false))
    );

    const normalizedEntities = Array.from(
      new Set(
        (testCase.expectedEntities ?? [])
          .map((e) => this.normalizeRomanian(e, true))
          .filter((e) => e.length > 0)
      )
    );

    const recognizedEntities = normalizedEntities.filter((entity) => {
      const pattern = new RegExp(
        `(?<![\\p{L}\\p{N}])${escapeRegex(entity)}(?![\\p{L}\\p{N}])`,
        "u"
      );
      return pattern.test(hypothesis);
    }).length;

    return {
      testId: testCase.id,
      provider,
      modelId,
      referenceText: testCase.referenceText,
      recognizedText,
      wordErrors,
      characterErrors,
      diacriticsInsensitiveErrors,
      expectedEntities: normalizedEntities.length,
      recognizedEntities,
      processingTimeMs,
      audioDurationSeconds: testCase.durationSeconds ?? null,
      estimatedCostEUR,
      localProcessing,
    };
  }

  aggregate(results: readonly APRomanianVoiceResult[]): APRomanianBenchmarkReport {
    if (results.length === 0) {
      throw new Error("Lista de rezultate nu poate fi goală.");
    }
    const providerKeys = new Set(results.map((r) => `${r.provider}::${r.modelId}`));
    if (providerKeys.size !== 1) {
      throw new Error("Agregarea necesită rezultate pentru un singur furnizor și model.");
    }
    const uniqueTests = new Set(results.map((r) => r.testId));
    if (uniqueTests.size !== results.length) {
      throw new Error("Există testId-uri duplicate în raport.");
    }

    const ratio = (num: number, den: number): number | null => (den > 0 ? num / den : null);

    let wordErr = 0;
    let refWords = 0;
    let charErr = 0;
    let refChars = 0;
    let insErr = 0;
    let insWords = 0;
    let expEntities = 0;
    let recEntities = 0;
    let audioSeconds = 0;
    let processingSecondsForTimed = 0;

    for (const r of results) {
      wordErr += r.wordErrors.totalErrors;
      refWords += r.wordErrors.referenceLength;
      charErr += r.characterErrors.totalErrors;
      refChars += r.characterErrors.referenceLength;
      insErr += r.diacriticsInsensitiveErrors.totalErrors;
      insWords += r.diacriticsInsensitiveErrors.referenceLength;
      expEntities += r.expectedEntities;
      recEntities += r.recognizedEntities;
      if (r.audioDurationSeconds !== null && r.audioDurationSeconds > 0) {
        audioSeconds += r.audioDurationSeconds;
        processingSecondsForTimed += r.processingTimeMs / 1000;
      }
    }

    const latencies = results.map((r) => r.processingTimeMs).sort((a, b) => a - b);
    const averageLatency =
      latencies.reduce((acc, v) => acc + v, 0) / latencies.length;

    const totalCost = results.every((r) => r.estimatedCostEUR !== null)
      ? Number(results.reduce((acc, r) => acc + (r.estimatedCostEUR ?? 0), 0).toFixed(6))
      : null;

    return {
      provider: results[0]!.provider,
      modelId: results[0]!.modelId,
      completedTests: results.length,
      wordErrorRate: ratio(wordErr, refWords),
      characterErrorRate: ratio(charErr, refChars),
      diacriticsInsensitiveWER: ratio(insErr, insWords),
      entityRecognitionRate: ratio(recEntities, expEntities),
      averageProcessingTimeMs: Number(averageLatency.toFixed(2)),
      medianProcessingTimeMs: computePercentile(latencies, 0.5),
      p95ProcessingTimeMs: computePercentile(latencies, 0.95),
      realTimeFactor: audioSeconds > 0 ? Number((processingSecondsForTimed / audioSeconds).toFixed(4)) : null,
      totalEstimatedCostEUR: totalCost,
      results: [...results],
    };
  }
}

export function calculateSimpleWer(params: {
  referenceWords: number;
  substitutions: number;
  deletions: number;
  insertions: number;
}): { errorRateRatio: number; percent: number } {
  const { referenceWords, substitutions, deletions, insertions } = params;
  if (referenceWords <= 0 || substitutions < 0 || deletions < 0 || insertions < 0) {
    throw new Error("Parametri WER invalizi.");
  }
  const ratio = (substitutions + deletions + insertions) / referenceWords;
  return {
    errorRateRatio: ratio,
    percent: Number((ratio * 100).toFixed(2)),
  };
}

export const AP_ROMANIAN_CORPUS_PLANNED_VOLUME = [
  { bucket: "Conversație generală", plannedCount: 200 },
  { bucket: "Business și management", plannedCount: 150 },
  { bucket: "Accesibilitate și autonomie", plannedCount: 150 },
  { bucket: "Legislație românească", plannedCount: 100 },
  { bucket: "Tehnologie și AI", plannedCount: 100 },
  { bucket: "Nume proprii și companii", plannedCount: 100 },
  { bucket: "Numere, date și valori", plannedCount: 100 },
  { bucket: "Comenzi vocale", plannedCount: 100 },
  { bucket: "Vorbire spontană", plannedCount: 200 },
  { bucket: "Accente regionale", plannedCount: 200 },
  { bucket: "Conversații în zgomot", plannedCount: 100 },
] as const;

export const AP_ROMANIAN_SEED_CORPUS: readonly APRomanianTestCase[] = [
  { id: "RO-001", referenceText: "Bună dimineața, AURA. Ce avem de făcut astăzi?", category: "GENERAL_CONVERSATION", split: "EVALUATION" },
  { id: "RO-002", referenceText: "Verifică toate mesajele primite și identifică prioritățile.", category: "VOICE_COMMANDS", split: "EVALUATION" },
  { id: "RO-003", referenceText: "Accesul, accesibilitatea și autonomia sunt principii fundamentale.", category: "ACCESSIBILITY", split: "EVALUATION" },
  { id: "RO-004", referenceText: "Analizează prevederile Legii 448 din 2006.", category: "LEGAL", expectedEntities: ["448", "2006"], split: "EVALUATION" },
  { id: "RO-005", referenceText: "Pregătește strategia pentru Romanian Accessibility Summit.", category: "PROFESSIONAL_VOCABULARY", expectedEntities: ["Romanian Accessibility Summit"], split: "EVALUATION" },
  { id: "RO-006", referenceText: "Bugetul maxim este de șase euro pe lună.", category: "NUMBERS", split: "EVALUATION" },
  { id: "RO-007", referenceText: "Integrează Sherpa ONNX cu AP Agent și AP Orchestrator.", category: "TECHNOLOGY", expectedEntities: ["Sherpa ONNX", "AP Agent", "AP Orchestrator"], split: "EVALUATION" },
  { id: "RO-008", referenceText: "Microsoft, Lenovo, BCR și Zitec.", category: "PROPER_NAMES", expectedEntities: ["Microsoft", "Lenovo", "BCR", "Zitec"], split: "EVALUATION" },
  { id: "RO-009", referenceText: "Oprește răspunsul și continuă să mă asculți.", category: "VOICE_COMMANDS", split: "EVALUATION" },
  { id: "RO-010", referenceText: "Nu mai asculta. Oprește microfonul.", category: "VOICE_COMMANDS", split: "EVALUATION" },
  { id: "RO-011", referenceText: "Știința, înțelegerea și îmbunătățirea continuă.", category: "GENERAL_CONVERSATION", split: "EVALUATION" },
  { id: "RO-012", referenceText: "Evenimentul începe pe 24 iunie 2027.", category: "DATES", split: "EVALUATION" },
  { id: "RO-013", referenceText: "Calculează valoarea fără TVA și valoarea totală.", category: "BUSINESS", split: "EVALUATION" },
  { id: "RO-014", referenceText: "Hei AURA, repetă ultimul răspuns.", category: "VOICE_COMMANDS", split: "EVALUATION" },
  { id: "RO-015", referenceText: "Stai puțin, nu asta am vrut să spun. Reformulează.", category: "SPONTANEOUS_SPEECH", split: "EVALUATION" },
];

export class APRomanianCorpusRegistry {
  private readonly items = new Map<string, APRomanianTestCase>();

  constructor(seed: readonly APRomanianTestCase[] = AP_ROMANIAN_SEED_CORPUS) {
    for (const item of seed) {
      this.register(item);
    }
  }

  register(testCase: APRomanianTestCase): void {
    if (!testCase.id.trim() || !testCase.referenceText.trim()) {
      throw new Error("Exemplul de corpus trebuie să aibă id și referenceText valide.");
    }
    const split: APRomanianCorpusSplit = testCase.split ?? "EVALUATION";
    const existing = this.items.get(testCase.id);
    if (existing && existing.split !== split) {
      throw new Error(`Contaminare corpus: '${testCase.id}' există deja în split-ul ${existing.split}.`);
    }
    this.items.set(testCase.id, { ...testCase, split });
  }

  getSplit(split: APRomanianCorpusSplit): APRomanianTestCase[] {
    return Array.from(this.items.values()).filter((item) => item.split === split);
  }

  diagnostics() {
    const all = Array.from(this.items.values());
    const evaluationCount = all.filter((i) => i.split === "EVALUATION").length;
    const adaptationCount = all.filter((i) => i.split === "ADAPTATION").length;
    const recordedAudioCount = all.filter((i) => Boolean(i.audioPath && i.audioSha256)).length;
    const plannedTotal = AP_ROMANIAN_CORPUS_PLANNED_VOLUME.reduce((acc, b) => acc + b.plannedCount, 0);

    return {
      plannedTargetExamples: plannedTotal,
      registeredSeedExamples: all.length,
      evaluationExamples: evaluationCount,
      adaptationExamples: adaptationCount,
      recordedAndVerifiedAudioExamples: recordedAudioCount,
      audioRecordedYet: recordedAudioCount > 0,
    };
  }
}

export interface APPersonalSpeechCorrection {
  recognizedPhrase: string;
  correctedPhrase: string;
  confirmedOccurrences: number;
  userApproved: boolean;
  enabled: boolean;
}

export interface APAdaptedTranscript {
  originalText: string;
  adaptedText: string;
  appliedCorrections: APPersonalSpeechCorrection[];
}

export class APPersonalSpeechAdapter {
  private readonly corrections = new Map<string, APPersonalSpeechCorrection>();

  constructor(private readonly minimumConfirmations = 3) {
    if (minimumConfirmations <= 0) {
      throw new Error("minimumConfirmations trebuie să fie pozitiv.");
    }
  }

  private normalizeKey(text: string): string {
    return text.trim().normalize("NFC").toLocaleLowerCase("ro-RO");
  }

  registerCorrection(correction: APPersonalSpeechCorrection): void {
    if (!correction.recognizedPhrase.trim() || !correction.correctedPhrase.trim()) {
      throw new Error("Fraza recunoscută și corecția nu pot fi goale.");
    }
    if (correction.confirmedOccurrences < 0) {
      throw new Error("Numărul de confirmări nu poate fi negativ.");
    }
    this.corrections.set(this.normalizeKey(correction.recognizedPhrase), { ...correction });
  }

  setEnabled(phrase: string, enabled: boolean): boolean {
    const key = this.normalizeKey(phrase);
    const existing = this.corrections.get(key);
    if (!existing) return false;
    this.corrections.set(key, { ...existing, enabled });
    return true;
  }

  removeCorrection(phrase: string): boolean {
    return this.corrections.delete(this.normalizeKey(phrase));
  }

  listCorrections(): APPersonalSpeechCorrection[] {
    return Array.from(this.corrections.values());
  }

  clear(): void {
    this.corrections.clear();
  }

  adapt(transcript: string, sensitiveCommand = false): APAdaptedTranscript {
    // Nu modifica automat comenzi financiare, permisiuni, destinatari sau acțiuni externe sensibile.
    if (sensitiveCommand) {
      return {
        originalText: transcript,
        adaptedText: transcript,
        appliedCorrections: [],
      };
    }

    const eligible = Array.from(this.corrections.values())
      .filter(
        (c) =>
          c.enabled &&
          c.userApproved &&
          c.confirmedOccurrences >= this.minimumConfirmations
      )
      .sort((a, b) => b.recognizedPhrase.length - a.recognizedPhrase.length);

    if (eligible.length === 0) {
      return {
        originalText: transcript,
        adaptedText: transcript,
        appliedCorrections: [],
      };
    }

    const byPhrase = new Map<string, APPersonalSpeechCorrection>();
    for (const c of eligible) {
      byPhrase.set(this.normalizeKey(c.recognizedPhrase), c);
    }

    const alternatives = eligible.map((c) => escapeRegex(c.recognizedPhrase.trim())).join("|");
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`,
      "giu"
    );

    const appliedSet = new Map<string, APPersonalSpeechCorrection>();
    // O singură trecere: corecțiile nu declanșează alte corecții în cascadă.
    const adaptedText = transcript.replace(pattern, (matched) => {
      const key = this.normalizeKey(matched);
      const correction = byPhrase.get(key);
      if (!correction) return matched;
      appliedSet.set(key, correction);
      return correction.correctedPhrase;
    });

    return {
      originalText: transcript,
      adaptedText,
      appliedCorrections: Array.from(appliedSet.values()),
    };
  }
}

export const AP_ACCESS_POWER_VOCABULARY_SUGGESTIONS: readonly APPersonalSpeechCorrection[] = [
  { recognizedPhrase: "Ape agent", correctedPhrase: "AP Agent", confirmedOccurrences: 0, userApproved: false, enabled: true },
  { recognizedPhrase: "Ape hunter", correctedPhrase: "AP Hunter", confirmedOccurrences: 0, userApproved: false, enabled: true },
  { recognizedPhrase: "Sharpa Onix", correctedPhrase: "Sherpa-ONNX", confirmedOccurrences: 0, userApproved: false, enabled: true },
  { recognizedPhrase: "Gemenii Live", correctedPhrase: "Gemini Live", confirmedOccurrences: 0, userApproved: false, enabled: true },
  { recognizedPhrase: "Groac", correctedPhrase: "Groq", confirmedOccurrences: 0, userApproved: false, enabled: true },
  { recognizedPhrase: "Ghid hub", correctedPhrase: "GitHub", confirmedOccurrences: 0, userApproved: false, enabled: true },
  { recognizedPhrase: "Acces Power", correctedPhrase: "Access Power", confirmedOccurrences: 0, userApproved: false, enabled: true },
  { recognizedPhrase: "Ape orchestrator", correctedPhrase: "AP Orchestrator", confirmedOccurrences: 0, userApproved: false, enabled: true },
];

export const AP_ACCESS_POWER_PROFESSIONAL_TERMS = [
  "Access Power",
  "AP Agent",
  "AURA",
  "AP Voice",
  "AP Orchestrator",
  "AP Hunter",
  "AP Events",
  "AP Cost Guard",
  "AP Standard",
  "Sherpa-ONNX",
  "Groq",
  "Gemini",
  "GitHub",
  "Legea 448/2006",
  "Unitate Protejată Autorizată",
  "fond de handicap",
  "AccessPower Standard",
] as const;

export const AP_PIPER_TTS_CRITERIA_8 = [
  "naturalness",
  "pronunciationClarity",
  "diacriticsPronunciation",
  "intonation",
  "conversationalRhythm",
  "properNamesPronunciation",
  "intelligibility",
  "prolongedListeningComfort",
] as const;

export type APPiperTtsCriterion = (typeof AP_PIPER_TTS_CRITERIA_8)[number];

export class APRomanianTtsEvaluation {
  private readonly scores = new Map<APPiperTtsCriterion, number>();

  setCriterionScore(criterion: APPiperTtsCriterion, score: number): void {
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      throw new Error("Scorul TTS trebuie să fie un întreg între 1 și 5.");
    }
    this.scores.set(criterion, score);
  }

  reset(): void {
    this.scores.clear();
  }

  summary() {
    const values = Array.from(this.scores.values());
    const evaluatedCount = values.length;
    const individualAverage =
      evaluatedCount > 0
        ? Number((values.reduce((acc, s) => acc + s, 0) / evaluatedCount).toFixed(2))
        : null;

    return {
      evaluatedCount,
      totalCriteria: AP_PIPER_TTS_CRITERIA_8.length,
      individualAverage,
      isValidatedMultiListenerMos: false as const,
      meetsMinimumTarget4Of5: individualAverage !== null ? individualAverage >= 4 : null,
    };
  }
}

export const AP_ROMANIAN_COMPARISON_MODELS = [
  { id: "whisper-tiny-multilingual", name: "Whisper Tiny multilingv", role: "STT", execution: "LOCAL" },
  { id: "whisper-base-int8", name: "Whisper Base multilingv INT8", role: "STT", execution: "LOCAL" },
  { id: "whisper-small-int8", name: "Whisper Small multilingv INT8", role: "STT", execution: "LOCAL" },
  { id: "groq-whisper-large-v3-turbo", name: "Whisper Large V3 Turbo", role: "STT", execution: "CLOUD_GROQ" },
  { id: "piper-mihai-medium", name: "Piper Mihai Medium", role: "TTS", execution: "LOCAL" },
  { id: "silero-vad", name: "Silero VAD", role: "VAD", execution: "LOCAL" },
  { id: "gtcrn-denoiser", name: "GTCRN", role: "DENOISER", execution: "LOCAL" },
  { id: "dpdfnet-denoiser", name: "DPDFNet", role: "DENOISER", execution: "LOCAL" },
] as const;

export const AP_ROMANIAN_ACCEPTANCE_CRITERIA = {
  maxWerClearSpeech: 0.1,
  maxWerSpontaneousSpeech: 0.2,
  maxWerModerateNoise: 0.25,
  maxCerClearSpeech: 0.05,
  minEntityRecognitionRate: 0.95,
  minCommandRecognitionAccuracy: 0.98,
  minMicStopSafetyPassRate: 1.0,
  minSubjectiveTtsScoreOf5: 4.0,
  maxLocalRealTimeFactorExclusive: 1.0,
  unauthorizedCloudProcessingAllowed: 0,
  note: "Praguri de proiectare propuse, nu măsurători efectuate pe dispozitiv.",
} as const;

export const AP_ROMANIAN_OPEN_SOURCE_DATASETS = [
  { name: "Mozilla Common Voice", purpose: "Corpus vocal multilingv" },
  { name: "OpenSLR", purpose: "Resurse de recunoaștere vocală" },
  { name: "CoRoLa", purpose: "Corpus de referință pentru limba română" },
  { name: "RACAI", purpose: "Cercetare lingvistică și AI în română" },
  { name: "Hugging Face Datasets", purpose: "Corpusuri și benchmark-uri publice" },
  { name: "JiWER", purpose: "Validare independentă WER și CER" },
  { name: "SpeechBrain", purpose: "Evaluare și procesare vocală" },
  { name: "Whisper", purpose: "Recunoaștere vocală multilingvă" },
  { name: "Sherpa-ONNX", purpose: "Inferență vocală locală" },
  { name: "Piper Voices", purpose: "Modele neuronale TTS" },
] as const;

export interface APVoiceConfigCandidate {
  id: string;
  sttModelId: string;
  ttsModelId: string;
  denoiserId: "NONE" | "GTCRN" | "DPDFNet";
  execution: "LOCAL" | "CLOUD_AUTHORIZED";
  securityPassed: boolean;
  privacyPassed: boolean;
  accessibilityPassed: boolean;
  micStopSafetyPassed: boolean;
  costGuardApproved: boolean;
  estimatedMonthlyCostEUR: number;
  requiredRamMB: number;
  measuredWer: number | null;
  measuredEntityRate: number | null;
  measuredRtf: number | null;
  measuredP95LatencyMs: number | null;
}

export interface APVoiceSelectionConstraints {
  availableRamMB: number;
  costGuardPaidAuthorized: boolean;
  remainingMonthlyBudgetEUR: number;
  allowCloudModels: boolean;
}

export interface APVoiceSelectionResult {
  selected: APVoiceConfigCandidate | null;
  rejected: Array<{ candidateId: string; reasons: string[] }>;
  requiresManualAction: string | null;
}

export function selectOptimalVoiceConfiguration(
  candidates: readonly APVoiceConfigCandidate[],
  constraints: APVoiceSelectionConstraints
): APVoiceSelectionResult {
  const rejected: Array<{ candidateId: string; reasons: string[] }> = [];
  const eligible: APVoiceConfigCandidate[] = [];

  for (const c of candidates) {
    const reasons: string[] = [];
    if (!c.securityPassed) reasons.push("Securitate nevalidată");
    if (!c.privacyPassed) reasons.push("Confidențialitate audio nevalidată");
    if (!c.accessibilityPassed) reasons.push("AccessPower Standard / accesibilitate nevalidată");
    if (!c.micStopSafetyPassed) reasons.push("Siguranță oprire microfon nevalidată");
    if (!c.costGuardApproved) reasons.push("Neaprobat de AP Cost Guard");
    if (c.requiredRamMB > constraints.availableRamMB) {
      reasons.push(`RAM insuficient (${c.requiredRamMB}MB > ${constraints.availableRamMB}MB)`);
    }
    if (c.execution === "CLOUD_AUTHORIZED") {
      if (!constraints.allowCloudModels) reasons.push("Mod cloud neautorizat de preferință");
      if (!constraints.costGuardPaidAuthorized && c.estimatedMonthlyCostEUR > 0) {
        reasons.push("Cost cloud fără consimțământ explicit AP Cost Guard");
      }
      if (c.estimatedMonthlyCostEUR > constraints.remainingMonthlyBudgetEUR) {
        reasons.push("Depășește bugetul rămas");
      }
    }
    if (c.measuredWer === null || c.measuredEntityRate === null || c.measuredRtf === null) {
      reasons.push("Lipsesc măsurătorile reale WER/NER/RTF (fail-closed)");
    }

    if (reasons.length > 0) {
      rejected.push({ candidateId: c.id, reasons });
    } else {
      eligible.push(c);
    }
  }

  if (eligible.length === 0) {
    return {
      selected: null,
      rejected,
      requiresManualAction:
        "Nicio configurație măsurată nu îndeplinește toate porțile obligatorii (securitate, accesibilitate, Cost Guard, metrici reale).",
    };
  }

  // Local-first preference unless accuracy clearly favors an eligible authorized candidate,
  // scored strictly among verified candidates (lower WER + lower RTF + local priority).
  eligible.sort((a, b) => {
    const score = (x: APVoiceConfigCandidate) =>
      (x.measuredWer ?? 1) * 100 +
      (1 - (x.measuredEntityRate ?? 0)) * 50 +
      (x.measuredRtf ?? 1) * 10 +
      (x.execution === "LOCAL" ? 0 : 15);
    return score(a) - score(b);
  });

  return {
    selected: eligible[0]!,
    rejected,
    requiresManualAction: null,
  };
}

export const ROMANIAN_VOICE_BENCHMARK_SPEC = {
  moduleId: "023",
  name: "AP Romanian Voice Benchmark",
  packageName: "com.accesspower.aura.benchmark",
  kotlinClasses: [
    "APRomanianVoiceBenchmark",
    "APRomanianSeedCorpus",
    "APPersonalSpeechAdapter",
  ],
  componentsCount: AP_ROMANIAN_BENCHMARK_20_COMPONENTS.length,
  plannedCorpusExamples: 1500,
  seedTextReferencesCount: AP_ROMANIAN_SEED_CORPUS.length,
  minimumAdapterConfirmations: 3,
  localTestApiCostEUR: 0.0,
  defaultMonthlyBudgetEUR: COST_GUARD_SPEC.defaultMonthlyLimitEUR,
  maxMonthlyBudgetEUR: COST_GUARD_SPEC.hardMonthlyCeilingEUR,
  automaticCloudSwitchAllowed: false,
  kotlinCompiledInWebContainer: false,
  realAudioRecordedYet: false,
} as const;

export function getRomanianVoiceBenchmarkSummary(): string {
  return `Modulul 023 (${ROMANIAN_VOICE_BENCHMARK_SPEC.name}) pregătește evaluarea limbii române pe ${ROMANIAN_VOICE_BENCHMARK_SPEC.componentsCount} componente (WER, CER, diacritice ș/ț/ă/â/î, NER, RTF, Piper Mihai, corpus ${ROMANIAN_VOICE_BENCHMARK_SPEC.seedTextReferencesCount} referințe inițiale spre 1.500 și adaptor personal într-o singură trecere fără modificarea comenzilor sensibile), cu selecție fail-closed și cost zero implicit.`;
}
