import type { AgentScope, MemoryEdge, MemoryItem, MemoryType } from "../lib/agent-types";

export type ProviderId =
  | "local-deterministic"
  | "local-llm"
  | "openai"
  | "qwen"
  | "deepseek"
  | "gemini";

export type EpistemicStatus = "fact" | "hypothesis" | "opinion" | "inference";

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Imagine sau PDF, în base64. Cererea merge doar la modelele care îl pot citi. */
export interface LlmFile {
  name: string;
  mimeType: string;
  data: string;
}

export interface LlmGenerateRequest {
  messages: LlmMessage[];
  /** Fișierele însoțesc ultimul mesaj al utilizatorului. */
  files?: LlmFile[];
  systemInstruction?: string;
  temperature?: number;
  maxTokens?: number;
  /** Un răspuns tăiat la limita de lungime e refuzat, iar cererea trece la următorul model. */
  refuseTruncated?: boolean;
  timeoutMs?: number;
  /** Răspuns în flux: primește tot textul brut scris până acum; `false` oprește scrisul. */
  onText?: (soFar: string) => boolean | void;
  responseFormat?: "text" | "json";
  jsonSchema?: Record<string, unknown>;
  preferLocal?: boolean;
  privacySensitive?: boolean;
  offlineOnly?: boolean;
  /** Modelul încercat primul, dacă are cheie. */
  prefer?: ProviderId;
  maxCostEur?: number;
  taskId?: string;
  agentId?: string;
  deterministicHint?: () => string | Promise<string>;
}

export interface LlmGenerateResult {
  text: string;
  provider: ProviderId;
  model: string;
  latencyMs: number;
  estimatedCostEur: number;
  tokensIn: number;
  tokensOut: number;
  fallbackUsed: boolean;
  degraded?: boolean;
  warnings: string[];
}

export interface LlmProviderAdapter {
  readonly id: ProviderId;
  readonly label: string;
  readonly isLocal: boolean;
  /** Estimarea dinaintea apelului; costul real vine din tariful modelului când `pricedByModel` e adevărat. */
  readonly costPer1MTokensEur: number;
  readonly pricedByModel?: boolean;
  /** Tipurile de fișiere citite. Lipsă = doar text. */
  acceptsFile?(mimeType: string): boolean;
  isConfigured(): boolean;
  generate(req: LlmGenerateRequest): Promise<{
    text: string;
    model: string;
    tokensIn?: number;
    tokensOut?: number;
  }>;
}

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitSnapshot {
  name: string;
  state: CircuitState;
  failures: number;
  consecutiveFailures: number;
  openedAt: number | null;
  lastError?: string;
}

export interface RecoveryPolicy {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  idempotencyKey?: string;
  circuitName?: string;
  loopSignature?: string;
  isRetryable?: (err: unknown) => boolean;
}

export interface BlockageReport {
  blocked: boolean;
  cause: string;
  attempts: number;
  degradedMode: boolean;
  recommendedNextStep: string;
  timestamp: string;
}

export interface TaskCheckpoint {
  taskId: string;
  idempotencyKey?: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "BLOCKED" | "FAILED";
  currentStep: string;
  completedSteps: string[];
  attempts: number;
  lastError?: string;
  payload?: Record<string, unknown>;
  updatedAt: string;
}

export interface SecurityAssessment {
  safeText: string;
  suspicious: boolean;
  riskLevel: "low" | "medium" | "high";
  detectedPatterns: string[];
  redactedCount: number;
}

export interface BudgetConfig {
  monthlyCeilingEur: number;
  maxApprovedMonthlyCeilingEur: number;
  dailyCeilingEur: number;
  perTaskCeilingEur: number;
  perAgentDailyCeilingEur: number;
  totalProjectCeilingEur: number;
  devCloudBudgetEur: number;
  userApprovedExtendedCeiling?: boolean;
  maxLiveVoiceSecondsPerDay?: number;
}

export interface BudgetSnapshot {
  monthKey: string;
  dateKey: string;
  monthlyCeilingEur: number;
  maxApprovedMonthlyCeilingEur: number;
  dailyCeilingEur: number;
  perTaskCeilingEur: number;
  perAgentDailyCeilingEur: number;
  totalProjectCeilingEur: number;
  devCloudBudgetEur: number;
  monthlySpentEur: number;
  dailySpentEur: number;
  totalCalls: number;
  totalTokensIn: number;
  totalTokensOut: number;
  blockedCalls: number;
  remainingMonthlyEur: number;
  remainingDailyEur: number;
  userApprovedExtendedCeiling: boolean;
}

export type AuditActionKind =
  | "read_local"
  | "web_research"
  | "save_memory"
  | "send_external_email"
  | "create_calendar_event"
  | "device_access"
  | "destructive_delete"
  | "autonomous_loop";

export interface PermissionMandate {
  allowWebResearch: boolean;
  allowExternalWrites: boolean;
  allowDeviceAccess: boolean;
  allowDestructiveActions: boolean;
  explicitlyApprovedActions?: AuditActionKind[];
}

export interface KnowledgeEntry extends MemoryItem {
  epistemicStatus: EpistemicStatus;
  verified: boolean;
  expiresAt?: string | null;
}

export interface KnowledgeRetrievalResult {
  memories: MemoryItem[];
  edges: MemoryEdge[];
  factsCount: number;
  hypothesesCount: number;
  summaryText: string;
  latencyMs: number;
}

export interface ConversationSummary {
  id: string;
  createdAt: string;
  messageCount: number;
  summary: string;
  extractedDecisions: string[];
  extractedCorrections: string[];
  topics: string[];
}

export interface CognitiveCritique {
  facts: string[];
  assumptions: string[];
  vulnerabilities: string[];
  redTeamCounterarguments: string[];
  blueTeamAlternatives: string[];
  nextSteps: string[];
  confidence: number;
}

export interface ProactiveSignal {
  id: string;
  dedupeKey: string;
  severity: "info" | "attention" | "critical";
  category:
    | "blocked_task"
    | "deadline_risk"
    | "upcoming_reminder"
    | "routine_due"
    | "upa_opportunity"
    | "memory_followup";
  title: string;
  message: string;
  recommendedAction: string;
  createdAt: string;
}

export type HunterMode =
  | "business"
  | "company"
  | "client"
  | "partner"
  | "sponsor"
  | "funding"
  | "technology"
  | "talent"
  | "speaker"
  | "legislative"
  | "market"
  | "opportunity"
  | "risk"
  | "competitive";

export interface HunterResearchRequest {
  mode: HunterMode;
  query: string;
  cui?: string;
  county?: string;
  depth?: "quick" | "full" | "deep";
  limit?: number;
}

export interface HunterFinding {
  id: string;
  title: string;
  entityType: string;
  relevanceScore: number;
  epistemicStatus: EpistemicStatus;
  summary: string;
  sourceLabel: string;
  sourceUrl?: string;
  recommendedApproach: string;
  metadata?: Record<string, unknown>;
}

export interface HunterResearchResult {
  mode: HunterMode;
  query: string;
  executedAt: string;
  findings: HunterFinding[];
  knowledgeEdges: Array<{ from: string; relation: string; to: string }>;
  strategicSynthesis: string;
  warnings: string[];
}

export type AgencyRole =
  | "director_operational"
  | "hunter_strategist"
  | "compliance_auditor"
  | "document_analyst"
  | "execution_planner";

export interface AgencySubTaskInput {
  id?: string;
  role: AgencyRole;
  goal: string;
  context?: string;
  scope?: AgentScope;
}

export interface A2AEnvelope {
  id: string;
  timestamp: string;
  from: string;
  to: string;
  intent: "DELEGATE" | "VERIFY" | "SYNTHESIZE" | "RECOVER";
  status: "COMPLETED" | "DEGRADED" | "FAILED";
  summary: string;
}

export interface AgencySubTaskOutput {
  id: string;
  role: AgencyRole;
  goal: string;
  status: "COMPLETED" | "DEGRADED" | "FAILED";
  output: string;
  confidence: number;
  providerUsed: ProviderId;
  warnings: string[];
  mandateEnforced?: PermissionMandate;
  recoveredFromFailure?: boolean;
}

export interface AgencyVerificationResult {
  passed: boolean;
  contradictions: string[];
  unverifiedClaims: string[];
  notes: string[];
}

export interface AgencyRunResult {
  runId: string;
  objective: string;
  subTasks: AgencySubTaskOutput[];
  envelopes: A2AEnvelope[];
  verification: AgencyVerificationResult;
  synthesis: string;
  memorySuggestions: Array<{ key: string; value: string; memoryType: MemoryType }>;
  budgetUsedEur: number;
  progress?: {
    totalSteps: number;
    completedSteps: number;
    recoveredSteps: number;
    failedSteps: number;
    percentComplete: number;
  };
}

export type DocumentFormat = "txt" | "md" | "csv" | "json" | "html";

export interface DocumentInput {
  name: string;
  content: string;
  format?: DocumentFormat;
}

export interface DocumentAnalysisResult {
  name: string;
  detectedFormat: DocumentFormat;
  charCount: number;
  wordCount: number;
  headings: string[];
  extractedCuis: string[];
  extractedIbans: string[];
  extractedAmounts: string[];
  extractedDates: string[];
  extractedLaws: string[];
  securityCheck: SecurityAssessment;
  summary: string;
  markdownExport: string;
  accessibleHtmlExport: string;
}

export interface DocumentCrossCheckResult {
  documents: DocumentAnalysisResult[];
  contradictions: string[];
  sharedEntities: string[];
}

export interface SttAdapter {
  readonly id: string;
  readonly runtime: "browser" | "server" | "native-android" | "native-desktop";
  readonly license: string;
  isAvailable(): boolean;
  transcribe(audioBytes: Uint8Array, mimeType?: string): Promise<{ text: string; language?: string }>;
}

export interface TtsAdapter {
  readonly id: string;
  readonly runtime: "browser" | "server" | "native-android" | "native-desktop";
  readonly license: string;
  isAvailable(): boolean;
  synthesize(text: string, voiceName?: string): Promise<{ audioBase64?: string; spokenDirectly?: boolean }>;
}

export interface VadAdapter {
  readonly id: string;
  readonly runtime: "browser" | "native-android" | "native-desktop";
  readonly license: string;
  isAvailable(): boolean;
  detectSpeech(pcmSamples: Float32Array, sampleRate: number): { isSpeech: boolean; energy: number };
}

export interface DeviceActionRequest {
  resource: "contacts" | "location" | "clipboard" | "files" | "android_intent";
  action?: string;
  target?: string;
  details?: string;
}

export interface DeviceActionResult {
  ok: boolean;
  runtime: "browser" | "native-android" | "unavailable";
  summary: string;
  data?: unknown;
  nativeRequirement?: string;
}

export interface DeviceAdapter {
  readonly id: string;
  readonly runtime: "browser" | "native-android";
  supportsResource(resource: DeviceActionRequest["resource"]): boolean;
  execute(req: DeviceActionRequest): Promise<DeviceActionResult>;
}
