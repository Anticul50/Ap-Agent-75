/**
 * AP AGENT — AP CLEAN ROOM ENGINE (APS-CLEAN-ROOM-019)
 *
 * Implements the TypeScript Clean Room orchestration engine, policy guardrails,
 * conservative risk classification, candidate re-validation gate, and heuristic
 * contract analyzers (`APContractAnalyzer` for Kotlin & TypeScript declarations)
 * matching `com.accesspower.aura.quality.APCleanRoomEngine`.
 *
 * Honesty & Safeguard Rules:
 * - Automatic deletion is strictly forbidden (`automaticDeletion: false`).
 * - Protected domains (`affectsPublicContract`, `affectsAccessibility`, `affectsSecurity`,
 *   `affectsCostGuard`) elevate any finding to at least `HIGH` risk.
 * - Unverified findings (`evidence === "UNVERIFIED"`) cannot be approved for automated change.
 * - External CI/CD tools (Detekt, Ktlint, Android Lint, Knip, jscpd, LeakCanary, Semgrep,
 *   OSV Scanner, R8, ATF) are cataloged as dev/CI toolchain specs and never loaded at runtime.
 */

export type APCleanRoomState =
  | "IDLE"
  | "SCANNING"
  | "ANALYZING"
  | "REVIEW_REQUIRED"
  | "VALIDATING"
  | "COMPLETED"
  | "BLOCKED"
  | "ERROR";

export type APFindingType =
  | "DEAD_CODE"
  | "DUPLICATE_CODE"
  | "UNUSED_IMPORT"
  | "UNUSED_DEPENDENCY"
  | "REDUNDANT_INTERFACE"
  | "REDUNDANT_ALLOCATION"
  | "MEMORY_LEAK"
  | "RESOURCE_LEAK"
  | "JNI_LEAK"
  | "BLOCKING_OPERATION"
  | "RACE_CONDITION"
  | "DEADLOCK_RISK"
  | "EXCESSIVE_BUFFERING"
  | "REDUNDANT_API_REQUEST"
  | "SECURITY_REGRESSION"
  | "ACCESSIBILITY_REGRESSION"
  | "CONTRACT_MISMATCH";

export type APRiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type APEvidenceLevel =
  | "UNVERIFIED"
  | "STATIC_ANALYSIS"
  | "COMPILER_VERIFIED"
  | "TEST_VERIFIED"
  | "RUNTIME_VERIFIED";

export type APFindingStatus =
  | "DETECTED"
  | "REVIEW_REQUIRED"
  | "APPROVED"
  | "REJECTED"
  | "RESOLVED"
  | "VALIDATED";

export interface APSourceLocation {
  file: string;
  startLine: number;
  endLine: number;
}

export interface APCleanRoomFinding {
  id: string;
  type: APFindingType;
  location: APSourceLocation;
  description: string;
  recommendation: string;
  risk: APRiskLevel;
  evidence: APEvidenceLevel;
  status: APFindingStatus;
  affectedModules?: string[];
  affectsPublicContract?: boolean;
  affectsAccessibility?: boolean;
  affectsSecurity?: boolean;
  affectsCostGuard?: boolean;
  estimatedRemovedLines?: number;
  estimatedMemorySavingsBytes?: number | null;
}

export interface APCleanRoomPolicy {
  preservePublicContracts: boolean;
  preserveAccessibility: boolean;
  preserveSecurity: boolean;
  preserveCostGuard: boolean;
  requireCompilation: boolean;
  requireRegressionTests: boolean;
  automaticDeletion: boolean;
  maximumParallelAnalyzers: number;
  analyzerTimeoutMs: number;
}

export interface APSourceSnapshot {
  revision: string;
  files: Record<string, string>;
  capturedAtMs?: number;
}

export interface APAnalyzerResult {
  analyzerId: string;
  findings: APCleanRoomFinding[];
  successful: boolean;
  error?: string | null;
}

export interface APCleanRoomAnalyzer {
  id: string;
  analyze(snapshot: APSourceSnapshot): Promise<APAnalyzerResult>;
}

export interface APValidationEvidence {
  baselineRevision: string;
  candidateRevision: string;
  compilationPassed: boolean | null;
  unitTestsPassed: boolean | null;
  integrationTestsPassed: boolean | null;
  accessibilityTestsPassed: boolean | null;
  securityTestsPassed: boolean | null;
  costGuardTestsPassed: boolean | null;
  publicContractsPreserved: boolean | null;
  evidenceReferences: string[];
}

export interface APCleanRoomReport {
  revision: string;
  state: APCleanRoomState;
  analyzedFiles: number;
  totalFindings: number;
  criticalFindings: number;
  highRiskFindings: number;
  reviewRequired: number;
  validatedFindings: number;
  failedAnalyzers: number;
  findings: APCleanRoomFinding[];
  releaseEligible: false;
}

const RISK_RANK: Record<APRiskLevel, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

export const DEFAULT_AP_CLEAN_ROOM_POLICY: APCleanRoomPolicy = {
  preservePublicContracts: true,
  preserveAccessibility: true,
  preserveSecurity: true,
  preserveCostGuard: true,
  requireCompilation: true,
  requireRegressionTests: true,
  automaticDeletion: false,
  maximumParallelAnalyzers: 4,
  analyzerTimeoutMs: 120_000,
};

export const AP_CLEAN_ROOM_DIRECTIONS_15 = [
  { id: "CR-01", name: "Dead Code Detection" },
  { id: "CR-02", name: "Duplicate Code Detection" },
  { id: "CR-03", name: "Dependency Optimization" },
  { id: "CR-04", name: "Contract Consolidation" },
  { id: "CR-05", name: "Memory Optimization" },
  { id: "CR-06", name: "Resource Lifecycle" },
  { id: "CR-07", name: "Coroutine Optimization" },
  { id: "CR-08", name: "JNI Resource Management" },
  { id: "CR-09", name: "Audio Buffer Optimization" },
  { id: "CR-10", name: "API Request Optimization" },
  { id: "CR-11", name: "Security Preservation" },
  { id: "CR-12", name: "Accessibility Preservation" },
  { id: "CR-13", name: "Architectural Consistency" },
  { id: "CR-14", name: "Functional Regression Prevention" },
  { id: "CR-15", name: "Continuous Code Quality" },
] as const;

export const AP_CLEAN_ROOM_TOOLCHAIN = [
  { tool: "Detekt", responsibility: "Analiză statică Kotlin", environment: "CI/CD / Gradle" },
  { tool: "Ktlint", responsibility: "Consistența codului Kotlin", environment: "CI/CD / Gradle" },
  { tool: "Android Lint", responsibility: "Erori Android și accesibilitate", environment: "CI/CD / Gradle" },
  { tool: "Knip", responsibility: "Cod și dependențe TypeScript neutilizate", environment: "CI/CD / Node" },
  { tool: "jscpd", responsibility: "Detectarea codului duplicat", environment: "CI/CD / Node" },
  { tool: "LeakCanary", responsibility: "Scurgeri de memorie Android", environment: "Android Debug" },
  { tool: "Semgrep", responsibility: "Analiză statică de securitate", environment: "CI/CD" },
  { tool: "OSV Scanner", responsibility: "Vulnerabilități în dependențe", environment: "CI/CD" },
  { tool: "R8", responsibility: "Optimizarea aplicației Android", environment: "Android Release Build" },
  {
    tool: "Accessibility Test Framework",
    responsibility: "Verificări automate de accesibilitate",
    environment: "Android Instrumentation",
  },
] as const;

export const AP_AURA_CONSOLIDATION_TARGETS = [
  { component: "Sherpa Runtime + Piper", optimization: "Proprietar unic pentru instanța TTS" },
  { component: "Audio Streaming + VAD", optimization: "Reducerea copierii bufferelor PCM" },
  { component: "Denoiser + AudioRecord", optimization: "Evitarea procesării redundante a zgomotului" },
  { component: "Keyword Spotter", optimization: "Partajarea fluxului audio existent" },
  { component: "Whisper Local + Groq", optimization: "Contract comun de transcriere" },
  { component: "GPT-OSS 20B + 120B", optimization: "Client HTTP și router comune" },
  { component: "Barge-In + Pipeline", optimization: "Mecanism unic de anulare" },
  { component: "Cost Guard", optimization: "Eliminarea rezervărilor financiare duplicate" },
  { component: "Accessibility", optimization: "Centralizarea feedbackului multimodal" },
  { component: "Native Bridge + Integration Engine", optimization: "Unificarea administrării ciclului de viață" },
  { component: "Model Registry", optimization: "Evitarea încărcării repetate a modelelor" },
  { component: "Health Monitor", optimization: "Monitorizare centralizată" },
  { component: "WebView Bridge", optimization: "Validarea originii și a mesajelor" },
] as const;

/**
 * Heuristic analyzer for Kotlin (.kt) and TypeScript (.ts / .tsx) top-level symbol collisions.
 * Produces findings marked UNVERIFIED / STATIC_ANALYSIS requiring AST / compiler verification.
 */
export class APContractAnalyzer implements APCleanRoomAnalyzer {
  readonly id = "ap-contract-analyzer";

  private readonly ktDeclarationPattern =
    /^(?:(?:public|internal|private|abstract|sealed|data|open|enum|value|annotation)\s+)*(class|interface|object)\s+([A-Za-z_][A-Za-z0-9_]*)/;
  private readonly ktPackagePattern = /^\s*package\s+([A-Za-z0-9_.]+)/;
  private readonly tsExportDeclPattern =
    /^export\s+(?:type|interface|class|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/;

  async analyze(snapshot: APSourceSnapshot): Promise<APAnalyzerResult> {
    const declarations: Array<{ qualifiedName: string; file: string; line: number; evidence: APEvidenceLevel }> = [];

    for (const [file, source] of Object.entries(snapshot.files)) {
      const lines = source.split(/\r?\n/);
      if (file.endsWith(".kt")) {
        let packageName = "";
        lines.forEach((line, idx) => {
          const pkgMatch = this.ktPackagePattern.exec(line);
          if (pkgMatch) packageName = pkgMatch[1]!;
          if (/^\s/.test(line)) return;
          const declMatch = this.ktDeclarationPattern.exec(line);
          if (declMatch) {
            declarations.push({
              qualifiedName: `${packageName}.${declMatch[2]}`,
              file,
              line: idx + 1,
              evidence: "UNVERIFIED",
            });
          }
        });
      } else if (/\.(ts|tsx)$/.test(file)) {
        lines.forEach((line, idx) => {
          const tsMatch = this.tsExportDeclPattern.exec(line);
          if (tsMatch) {
            declarations.push({
              qualifiedName: `ts.${tsMatch[1]}`,
              file,
              line: idx + 1,
              evidence: "STATIC_ANALYSIS",
            });
          }
        });
      }
    }

    const grouped = new Map<string, typeof declarations>();
    for (const decl of declarations) {
      const list = grouped.get(decl.qualifiedName) ?? [];
      list.push(decl);
      grouped.set(decl.qualifiedName, list);
    }

    const findings: APCleanRoomFinding[] = [];
    for (const [name, list] of grouped.entries()) {
      if (list.length <= 1) continue;
      for (const decl of list) {
        findings.push({
          id: `${this.id}:${decl.file}:${decl.line}:${name}`,
          type: "CONTRACT_MISMATCH",
          location: { file: decl.file, startLine: decl.line, endLine: decl.line },
          description: `Declarație potențial duplicată: ${name}`,
          recommendation: "Verifică source set, scope, AST și contractele înainte de consolidare.",
          risk: "HIGH",
          evidence: decl.evidence,
          status: "DETECTED",
          affectsPublicContract: true,
        });
      }
    }

    return {
      analyzerId: this.id,
      findings,
      successful: true,
    };
  }
}

export class APCleanRoomEngine {
  private state: APCleanRoomState = "IDLE";
  private snapshot: APSourceSnapshot | null = null;
  private findings: APCleanRoomFinding[] = [];
  private failedAnalyzers = 0;

  constructor(
    private readonly analyzers: readonly APCleanRoomAnalyzer[],
    private readonly policy: APCleanRoomPolicy = DEFAULT_AP_CLEAN_ROOM_POLICY
  ) {
    if (policy.maximumParallelAnalyzers <= 0 || policy.analyzerTimeoutMs <= 0) {
      throw new Error("Parametrii de execuție ai Clean Room sunt invalizi.");
    }
    if (policy.automaticDeletion) {
      throw new Error("Ștergerea automată este interzisă în AP Clean Room.");
    }
    if (
      !policy.preserveAccessibility ||
      !policy.preserveSecurity ||
      !policy.preserveCostGuard ||
      !policy.preservePublicContracts ||
      !policy.requireCompilation ||
      !policy.requireRegressionTests
    ) {
      throw new Error("Politicile de protecție AP Clean Room nu pot fi dezactivate.");
    }
    const ids = new Set(analyzers.map((a) => a.id));
    if (ids.size !== analyzers.length) {
      throw new Error("Analizatoarele AP Clean Room trebuie să aibă ID-uri unice.");
    }
  }

  getState(): APCleanRoomState {
    return this.state;
  }

  async scan(source: APSourceSnapshot): Promise<APCleanRoomReport> {
    if (!source.revision.trim() || Object.keys(source.files).length === 0 || this.analyzers.length === 0) {
      this.state = "ERROR";
      throw new Error("Snapshot sursă sau listă de analizatoare invalidă.");
    }

    this.snapshot = source;
    this.findings = [];
    this.failedAnalyzers = 0;
    this.state = "SCANNING";

    const results: APAnalyzerResult[] = [];
    for (let i = 0; i < this.analyzers.length; i += this.policy.maximumParallelAnalyzers) {
      const batch = this.analyzers.slice(i, i + this.policy.maximumParallelAnalyzers);
      const batchResults = await Promise.all(
        batch.map(async (analyzer) => {
          try {
            return await analyzer.analyze(source);
          } catch (err) {
            return {
              analyzerId: analyzer.id,
              findings: [],
              successful: false,
              error: err instanceof Error ? err.message : String(err),
            } satisfies APAnalyzerResult;
          }
        })
      );
      results.push(...batchResults);
    }

    this.state = "ANALYZING";
    this.failedAnalyzers = results.filter((r) => !r.successful).length;

    const dedup = new Map<string, APCleanRoomFinding>();
    for (const f of results.flatMap((r) => r.findings)) {
      const key = `${f.type}|${f.location.file}|${f.location.startLine}|${f.location.endLine}|${f.description}`;
      if (!dedup.has(key)) {
        dedup.set(key, this.classifyFinding(f));
      }
    }

    this.findings = Array.from(dedup.values()).sort(
      (a, b) => RISK_RANK[b.risk] - RISK_RANK[a.risk]
    );

    if (this.failedAnalyzers > 0) {
      this.state = "BLOCKED";
    } else if (this.findings.length > 0) {
      this.state = "REVIEW_REQUIRED";
    } else {
      this.state = "COMPLETED";
    }

    return this.publishReport();
  }

  private classifyFinding(finding: APCleanRoomFinding): APCleanRoomFinding {
    const isProtected = Boolean(
      finding.affectsPublicContract ||
        finding.affectsAccessibility ||
        finding.affectsSecurity ||
        finding.affectsCostGuard
    );
    const elevatedRisk: APRiskLevel =
      isProtected && RISK_RANK[finding.risk] < RISK_RANK.HIGH ? "HIGH" : finding.risk;
    return {
      ...finding,
      risk: elevatedRisk,
      status: "REVIEW_REQUIRED",
    };
  }

  approveFinding(findingId: string, reviewedByAuthorizedUser: boolean): void {
    if (!reviewedByAuthorizedUser) {
      throw new Error("Aprobarea necesită revizuire de către utilizatorul autorizat.");
    }
    const target = this.findings.find((f) => f.id === findingId);
    if (!target) {
      throw new Error(`Constatarea nu există: ${findingId}`);
    }
    if (target.evidence === "UNVERIFIED") {
      throw new Error("Constatările UNVERIFIED nu pot fi aprobate fără dovadă statică/compilator.");
    }
    this.findings = this.findings.map((f) =>
      f.id === findingId ? { ...f, status: "APPROVED" } : f
    );
  }

  rejectFinding(findingId: string): void {
    this.findings = this.findings.map((f) =>
      f.id === findingId ? { ...f, status: "REJECTED" } : f
    );
  }

  async validateCandidate(
    candidate: APSourceSnapshot,
    evidence: APValidationEvidence,
    resolvedFindingIds: ReadonlySet<string>
  ): Promise<APCleanRoomReport> {
    if (!this.snapshot) {
      throw new Error("Nu există snapshot de referință (baseline).");
    }
    this.state = "VALIDATING";

    if (
      evidence.baselineRevision !== this.snapshot.revision ||
      evidence.candidateRevision !== candidate.revision ||
      candidate.revision === this.snapshot.revision ||
      evidence.evidenceReferences.length === 0
    ) {
      this.state = "BLOCKED";
      throw new Error("Dovezi de revizie invalide pentru validarea candidatului.");
    }

    const approvedIds = new Set(
      this.findings.filter((f) => f.status === "APPROVED").map((f) => f.id)
    );
    for (const id of resolvedFindingIds) {
      if (!approvedIds.has(id)) {
        this.state = "BLOCKED";
        throw new Error(`Constatarea ${id} nu este aprobată.`);
      }
    }

    const validationPassed =
      evidence.compilationPassed === true &&
      evidence.unitTestsPassed === true &&
      evidence.integrationTestsPassed === true &&
      evidence.accessibilityTestsPassed === true &&
      evidence.securityTestsPassed === true &&
      evidence.costGuardTestsPassed === true &&
      evidence.publicContractsPreserved === true;

    if (!validationPassed) {
      this.state = "BLOCKED";
      return this.publishReport();
    }

    const candidateResults = await Promise.all(
      this.analyzers.map(async (analyzer) => {
        try {
          return await analyzer.analyze(candidate);
        } catch {
          return { analyzerId: analyzer.id, findings: [], successful: false };
        }
      })
    );

    const anyFailed = candidateResults.some((r) => !r.successful);
    const anyBlocking = candidateResults
      .flatMap((r) => r.findings)
      .map((f) => this.classifyFinding(f))
      .some((f) => f.risk === "CRITICAL" || f.risk === "HIGH");

    if (anyFailed || anyBlocking) {
      this.state = "BLOCKED";
      return this.publishReport();
    }

    this.findings = this.findings.map((f) =>
      resolvedFindingIds.has(f.id) ? { ...f, status: "RESOLVED" } : f
    );
    this.state = "REVIEW_REQUIRED";
    return this.publishReport();
  }

  private publishReport(): APCleanRoomReport {
    return {
      revision: this.snapshot?.revision ?? "",
      state: this.state,
      analyzedFiles: this.snapshot ? Object.keys(this.snapshot.files).length : 0,
      totalFindings: this.findings.length,
      criticalFindings: this.findings.filter((f) => f.risk === "CRITICAL").length,
      highRiskFindings: this.findings.filter((f) => f.risk === "HIGH").length,
      reviewRequired: this.findings.filter((f) => f.status === "REVIEW_REQUIRED").length,
      validatedFindings: this.findings.filter((f) => f.status === "VALIDATED").length,
      failedAnalyzers: this.failedAnalyzers,
      findings: [...this.findings],
      releaseEligible: false,
    };
  }
}

export const CLEAN_ROOM_SPEC = {
  moduleId: "019",
  name: "AP Clean Room",
  packageName: "com.accesspower.aura.quality",
  classes: ["APCleanRoomEngine", "APContractAnalyzer"],
  directionsCount: AP_CLEAN_ROOM_DIRECTIONS_15.length,
  toolchainCount: AP_CLEAN_ROOM_TOOLCHAIN.length,
  consolidationTargetsCount: AP_AURA_CONSOLIDATION_TARGETS.length,
  automaticDeletionAllowed: false,
  automaticReleaseEligible: false,
} as const;

export function getCleanRoomSummary(): string {
  return `Modulul 019 (${CLEAN_ROOM_SPEC.name}) asigură auditul și consolidarea structurală controlată pe 15 direcții (CR-01..CR-15), fără ștergere automată și cu blocarea release-ului până la verificarea compilării, testelor, securității, accesibilității și Cost Guard.`;
}
