import type {
  A2AEnvelope,
  AgencyRole,
  AgencyRunResult,
  AgencySubTaskInput,
  AgencySubTaskOutput,
  AgencyVerificationResult,
  PermissionMandate,
} from "./types";
import type { MemoryItem, MemoryType } from "../lib/agent-types";
import { HybridModelRouter } from "./hybrid-router";
import { defaultTaskCheckpoints, TaskCheckpointStore, withRecovery } from "./recovery";
import { guardUntrustedContent, verifyPermissionMandate } from "./security-cost-guard";
import { buildCognitiveDirectives } from "./cognitive-engine";

const ROLE_INSTRUCTIONS: Record<
  AgencyRole,
  {
    name: string;
    scope: MemoryItem["sharedWith"][number];
    instruction: string;
    mandate: PermissionMandate;
  }
> = {
  director_operational: {
    name: "AP Director Operațional",
    scope: "AP Agent",
    instruction:
      "Coordonezi execuția, identifici riscurile strategice (Red Team), propui alternative superioare (Blue Team) și sintetizezi planul clar.",
    mandate: {
      allowWebResearch: true,
      allowExternalWrites: false,
      allowDeviceAccess: false,
      allowDestructiveActions: false,
    },
  },
  hunter_strategist: {
    name: "AP Hunter Strategist",
    scope: "AP Hunter",
    instruction:
      "Analizezi piețe, companii, CUI-uri, parteneri, sponsori, finanțări și eligibilitate UPA (Legea 448/2006) pe bază de dovezi verificabile.",
    mandate: {
      allowWebResearch: true,
      allowExternalWrites: false,
      allowDeviceAccess: false,
      allowDestructiveActions: false,
    },
  },
  compliance_auditor: {
    name: "AP Compliance & Audit",
    scope: "AP Agency",
    instruction:
      "Auditezi conformitatea legală (Legea 448/2006, GDPR, EN 301 549, AccessPower Standard APS) și semnalezi vulnerabilitățile juridice.",
    mandate: {
      allowWebResearch: false,
      allowExternalWrites: false,
      allowDeviceAccess: false,
      allowDestructiveActions: false,
    },
  },
  document_analyst: {
    name: "AP Document Analyst",
    scope: "AP Studio",
    instruction:
      "Extragi structuri financiare, termene, contradicții și obligații contractuale din documente fără a inventa date.",
    mandate: {
      allowWebResearch: false,
      allowExternalWrites: false,
      allowDeviceAccess: false,
      allowDestructiveActions: false,
    },
  },
  execution_planner: {
    name: "AP Execution Planner",
    scope: "AP Events",
    instruction:
      "Transformi concluziile în task-uri concrete cu termene, responsabili, rute de automatizare și criterii de verificare.",
    mandate: {
      allowWebResearch: false,
      allowExternalWrites: true,
      allowDeviceAccess: false,
      allowDestructiveActions: false,
    },
  },
};

export function planDefaultSubTasks(objective: string): AgencySubTaskInput[] {
  const lower = objective.toLowerCase();
  const tasks: AgencySubTaskInput[] = [
    {
      role: "hunter_strategist",
      goal: `Identifică fapte, actori relevanți, date de piață și oportunități concrete pentru: ${objective}`,
    },
    {
      role: "compliance_auditor",
      goal: `Evaluează riscurile, blocajele, legislația aplicabilă și punctele slabe (Red Team) pentru: ${objective}`,
    },
    {
      role: "execution_planner",
      goal: `Formulează planul optim pas-cu-pas (Blue Team) cu priorități și livrabile pentru: ${objective}`,
    },
  ];

  if (/\b(document|contract|factura|csv|json|raport|pdf|oferta)\b/.test(lower)) {
    tasks.push({
      role: "document_analyst",
      goal: `Verifică cerințele documentare și datele financiare necesare pentru: ${objective}`,
    });
  }
  return tasks;
}

/**
 * Mutual verification pass checking sub-agent outputs for contradictions,
 * hallucinated metrics, or missing evidence warnings.
 */
export function verifySubAgentOutputs(
  outputs: AgencySubTaskOutput[]
): AgencyVerificationResult {
  const contradictions: string[] = [];
  const unverifiedClaims: string[] = [];
  const notes: string[] = [];

  const failed = outputs.filter((o) => o.status === "FAILED");
  if (failed.length > 0) {
    notes.push(`${failed.length} sub-agenți nu au putut finaliza execuția completă.`);
  }

  const recovered = outputs.filter((o) => o.recoveredFromFailure);
  if (recovered.length > 0) {
    notes.push(`${recovered.length} sub-agenți au fost recuperați prin fallback determinist.`);
  }

  const cuiMatches = new Map<string, Set<string>>();
  for (const out of outputs) {
    const matches = out.output.match(/\bCUI\s*[:#]?\s*(\d{4,10})\b/gi) || [];
    for (const m of matches) {
      const digits = m.replace(/\D/g, "");
      if (digits) {
        if (!cuiMatches.has(digits)) cuiMatches.set(digits, new Set());
        cuiMatches.get(digits)!.add(out.role);
      }
    }

    if (/\b(garantat 100%|profit garantat|fara niciun risc|fără niciun risc)\b/i.test(out.output)) {
      unverifiedClaims.push(
        `Agentul ${out.role} conține o afirmație absolută nefundamentată ("garantat / fără risc").`
      );
    }
  }

  if (cuiMatches.size > 1) {
    contradictions.push(
      `Sub-agenții referă CUI-uri diferite în aceeași analiză: ${Array.from(cuiMatches.keys()).join(", ")}. Verifică entitatea exactă.`
    );
  }

  return {
    passed: contradictions.length === 0 && failed.length === 0,
    contradictions,
    unverifiedClaims,
    notes,
  };
}

export class ApAgencyOrchestrator {
  private readonly router: HybridModelRouter;
  private readonly checkpoints: TaskCheckpointStore;

  constructor(router: HybridModelRouter, checkpoints: TaskCheckpointStore = defaultTaskCheckpoints) {
    this.router = router;
    this.checkpoints = checkpoints;
  }

  public async run(params: {
    objective: string;
    subTasks?: AgencySubTaskInput[];
    memoryItems?: MemoryItem[];
    externalEvidenceText?: string;
    maxBudgetEur?: number;
    offlineOnly?: boolean;
  }): Promise<AgencyRunResult> {
    const runId = `agency-${Date.now()}`;
    const tasks =
      params.subTasks && params.subTasks.length > 0
        ? params.subTasks.slice(0, 5)
        : planDefaultSubTasks(params.objective);

    const safeExternal = params.externalEvidenceText
      ? guardUntrustedContent(params.externalEvidenceText, "agency_evidence", 6000).safeText
      : "";

    this.checkpoints.saveCheckpoint({
      taskId: runId,
      status: "RUNNING",
      currentStep: "delegating_subtasks",
      completedSteps: [],
      attempts: 1,
      payload: { objective: params.objective, taskCount: tasks.length },
    });

    const envelopes: A2AEnvelope[] = [];
    let totalCostEur = 0;

    // Parallel bounded sub-agent delegation with mandate check, checkpoints & deterministic failure recovery
    const outputs: AgencySubTaskOutput[] = await Promise.all(
      tasks.map(async (st, idx) => {
        const subId = st.id || `sub-${idx + 1}-${st.role}`;
        const meta = ROLE_INSTRUCTIONS[st.role];
        const mandateCheck = verifyPermissionMandate(meta.mandate, "read_local");
        if (!mandateCheck.allowed) {
          return {
            id: subId,
            role: st.role,
            goal: st.goal,
            status: "FAILED",
            output: mandateCheck.reason || "Mandat blocat.",
            confidence: 0,
            providerUsed: "local-deterministic",
            warnings: ["Permisiune respinsă de mandatul de rol."],
            mandateEnforced: meta.mandate,
          };
        }

        const scopedMem = (params.memoryItems || [])
          .filter((m) => !m.validTo && m.sharedWith.includes(meta.scope))
          .slice(0, 8)
          .map((m) => `- ${m.key}: ${m.value}`)
          .join("\n");

        const sysPrompt =
          `Ești ${meta.name}. ${meta.instruction}\n` +
          `${buildCognitiveDirectives(Boolean(safeExternal))}\n` +
          (scopedMem ? `Memorie autorizată (${meta.scope}):\n${scopedMem}` : "");

        const userPrompt =
          `Obiectiv global: ${params.objective}\n` +
          `Sarcina ta specifică: ${st.goal}\n` +
          (st.context ? `Context suplimentar: ${st.context}\n` : "") +
          (safeExternal ? `Dovezi disponibile:\n${safeExternal}\n` : "") +
          `Răspunde concis în maximum 180 de cuvinte, structurat pe Fapte, Riscuri și Recomandări.`;

        const deterministicFallbackText = () =>
          `[${meta.name}] Analiză locală deterministă pentru „${st.goal}”. Confirmă datele primare (CUI, buget, temei legal) și definește criteriul măsurabil de acceptanță.`;

        const res = await withRecovery(
          () =>
            this.router.generate({
              messages: [{ role: "user", content: userPrompt }],
              systemInstruction: sysPrompt,
              maxTokens: 650,
              taskId: `${runId}:${subId}`,
              agentId: meta.name,
              maxCostEur: params.maxBudgetEur ? params.maxBudgetEur / tasks.length : 0.25,
              offlineOnly: params.offlineOnly,
              deterministicHint: deterministicFallbackText,
            }),
          {
            circuitName: `agency:${st.role}`,
            maxRetries: 1,
            timeoutMs: 18_000,
          }
        );

        if (res.ok) {
          totalCostEur += res.value.estimatedCostEur;
          const degraded = res.value.fallbackUsed || res.value.provider === "local-deterministic";
          envelopes.push({
            id: `env-${subId}`,
            timestamp: new Date().toISOString(),
            from: "AP Director",
            to: meta.name,
            intent: "DELEGATE",
            status: degraded ? "DEGRADED" : "COMPLETED",
            summary: res.value.text.slice(0, 140),
          });
          this.checkpoints.saveCheckpoint({
            taskId: `${runId}:${subId}`,
            status: "COMPLETED",
            currentStep: meta.name,
            completedSteps: [meta.name],
            attempts: res.attempts,
          });
          return {
            id: subId,
            role: st.role,
            goal: st.goal,
            status: degraded ? "DEGRADED" : "COMPLETED",
            output: res.value.text,
            confidence: degraded ? 0.68 : 0.88,
            providerUsed: res.value.provider,
            warnings: res.value.warnings,
            mandateEnforced: meta.mandate,
          };
        }

        // Real recovery loop: re-route failed sub-task onto guaranteed offline deterministic analyzer
        const cause = "report" in res ? res.report.cause : "Eroare sub-agent";
        const recoveredText = deterministicFallbackText();
        envelopes.push({
          id: `env-recover-${subId}`,
          timestamp: new Date().toISOString(),
          from: "AP Recovery Loop",
          to: meta.name,
          intent: "RECOVER",
          status: "DEGRADED",
          summary: `Sub-agent recuperat local după eșec (${cause.slice(0, 90)})`,
        });
        this.checkpoints.saveCheckpoint({
          taskId: `${runId}:${subId}`,
          status: "COMPLETED",
          currentStep: `${meta.name}:recovered`,
          completedSteps: ["recovery_fallback"],
          attempts: "report" in res ? res.report.attempts : 1,
          lastError: cause,
        });

        return {
          id: subId,
          role: st.role,
          goal: st.goal,
          status: "DEGRADED",
          output: recoveredText,
          confidence: 0.58,
          providerUsed: "local-deterministic",
          warnings: [`Recuperat automat după eroare: ${cause}`],
          mandateEnforced: meta.mandate,
          recoveredFromFailure: true,
        };
      })
    );

    const verification = verifySubAgentOutputs(outputs);
    envelopes.push({
      id: `env-verify-${Date.now()}`,
      timestamp: new Date().toISOString(),
      from: "AP Verification Gate",
      to: "AP Director",
      intent: "VERIFY",
      status: verification.passed ? "COMPLETED" : "DEGRADED",
      summary: verification.passed
        ? "Verificare încrucișată trecută fără contradicții."
        : `Avertismente: ${[...verification.contradictions, ...verification.unverifiedClaims].join("; ")}`,
    });

    const synthPrompt =
      `Ești Directorul Operațional AP Agent. Sintetizează rezultatele sub-agenților de mai jos pentru obiectivul „${params.objective}” într-un răspuns executiv unitar în limba română.\n\n` +
      outputs.map((o) => `### ${o.role} (${o.status})\n${o.output}`).join("\n\n") +
      `\n\nRezultatul verificării încrucișate:\nContradicții: ${verification.contradictions.join(" | ") || "Niciuna"}\nAfirmații neverificate: ${verification.unverifiedClaims.join(" | ") || "Niciuna"}`;

    const synthRes = await this.router.generate({
      messages: [{ role: "user", content: synthPrompt }],
      systemInstruction: buildCognitiveDirectives(true),
      maxTokens: 900,
      taskId: `${runId}:synthesis`,
      agentId: "AP Director",
      offlineOnly: params.offlineOnly,
      deterministicHint: () =>
        outputs.map((o) => `• ${ROLE_INSTRUCTIONS[o.role].name}: ${o.output}`).join("\n\n"),
    });

    totalCostEur += synthRes.estimatedCostEur;

    const completedSteps = outputs.filter((o) => o.status !== "FAILED").length;
    const recoveredSteps = outputs.filter((o) => o.recoveredFromFailure).length;
    const failedSteps = outputs.filter((o) => o.status === "FAILED").length;
    const progress = {
      totalSteps: outputs.length,
      completedSteps,
      recoveredSteps,
      failedSteps,
      percentComplete: Math.round((completedSteps / Math.max(1, outputs.length)) * 100),
    };

    this.checkpoints.saveCheckpoint({
      taskId: runId,
      status: failedSteps === 0 ? "COMPLETED" : "BLOCKED",
      currentStep: "synthesis_complete",
      completedSteps: outputs.map((o) => o.id),
      attempts: 1,
      payload: progress,
    });

    const memorySuggestions: Array<{ key: string; value: string; memoryType: MemoryType }> = [
      {
        key: `Decizie Agenție: ${params.objective.slice(0, 48)}`,
        value: synthRes.text.slice(0, 240),
        memoryType: "decizionala",
      },
    ];

    return {
      runId,
      objective: params.objective,
      subTasks: outputs,
      envelopes,
      verification,
      synthesis: synthRes.text,
      memorySuggestions,
      budgetUsedEur: Number(totalCostEur.toFixed(6)),
      progress,
    };
  }
}
