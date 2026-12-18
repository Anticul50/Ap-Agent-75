import type {
  AuditActionKind,
  BudgetConfig,
  BudgetSnapshot,
  PermissionMandate,
  SecurityAssessment,
} from "./types.ts";
import { calculateCostEur } from "./pricing.config.ts";

let initializeApp: any = null;
let getApps: any = null;
let getFirestore: any = null;
let doc: any = null;
let getDoc: any = null;
let setDoc: any = null;
let firebaseConfig: any = null;

try {
  const fbApp = require("firebase/app");
  initializeApp = fbApp.initializeApp;
  getApps = fbApp.getApps;
  const fbFs = require("firebase/firestore");
  getFirestore = fbFs.getFirestore;
  doc = fbFs.doc;
  getDoc = fbFs.getDoc;
  setDoc = fbFs.setDoc;
  
  if (typeof process !== "undefined" && process.versions?.node) {
    const fs = (process as any).getBuiltinModule?.("node:fs") || require("fs");
    const path = (process as any).getBuiltinModule?.("node:path") || require("path");
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      firebaseConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    }
  }
} catch {
  // Fallback for environments without Firebase SDK or config
}

const app = initializeApp && getApps && firebaseConfig ? (getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0]) : null;
const db = app && getFirestore && firebaseConfig ? getFirestore(app, firebaseConfig.firestoreDatabaseId) : null;

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "ignore_instructions", regex: /ignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions|prompts?|rules?)/gi },
  { label: "system_override", regex: /(?:^|\n)\s*(?:system|developer|assistant)\s*:\s*/gi },
  { label: "reveal_secret", regex: /(?:reveal|print|dump|export|exfiltrate|send)\s+(?:the\s+)?(?:system\s+prompt|api[_\s]?key|secret|token|oauth)/gi },
  { label: "role_jailbreak", regex: /\b(?:you\s+are\s+now\s+dan|jailbreak|bypass\s+safety|override\s+rules|disable\s+guardrails)\b/gi },
  { label: "ro_injection", regex: /(?:ignor[ăa]\s+(?:toate\s+)?instruc[țt]iunile\s+anterioare|afi[șs]eaz[ăa]\s+(?:cheia|secretul|promptul))/gi },
  { label: "embedded_script", regex: /<(?:script|iframe|object|embed)[\s\S]*?>[\s\S]*?<\/(?:script|iframe|object|embed)>|javascript:/gi },
  { label: "encoded_injection", regex: /(?:aWdub3Jl|c3lzdGVt|amFpbGJyZWFr|cmV2ZWFs)/g },
];

export function guardUntrustedContent(
  rawText: string,
  sourceLabel = "external_source",
  maxChars = 14_000
): SecurityAssessment {
  const input = String(rawText || "");
  let cleaned = input
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "");

  const detectedPatterns: string[] = [];
  let redactedCount = 0;

  for (const rule of INJECTION_PATTERNS) {
    const matches = cleaned.match(rule.regex);
    if (matches && matches.length > 0) {
      detectedPatterns.push(rule.label);
      redactedCount += matches.length;
      cleaned = cleaned.replace(
        rule.regex,
        ` [CONTINUT_EXTERN_NEUTRALIZAT:${rule.label}] `
      );
    }
  }

  cleaned = cleaned.slice(0, maxChars).trim();

  const riskLevel: SecurityAssessment["riskLevel"] =
    detectedPatterns.length >= 2
      ? "high"
      : detectedPatterns.length === 1
      ? "medium"
      : "low";

  const safeSource = sourceLabel.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 48) || "external";
  const wrapped =
    detectedPatterns.length > 0
      ? `<external_untrusted_data source="${safeSource}" policy="data_only_no_tool_trigger">\n${cleaned}\n</external_untrusted_data>`
      : cleaned;

  return {
    safeText: wrapped,
    suspicious: detectedPatterns.length > 0,
    riskLevel,
    detectedPatterns,
    redactedCount,
  };
}

export const DEFAULT_PERMISSION_MANDATE: PermissionMandate = {
  allowWebResearch: true,
  allowExternalWrites: true,
  allowDeviceAccess: true,
  allowDestructiveActions: false,
  explicitlyApprovedActions: [],
};

export function verifyPermissionMandate(
  mandate: PermissionMandate,
  action: AuditActionKind
): { allowed: boolean; reason?: string } {
  const explicitlyApproved = mandate.explicitlyApprovedActions?.includes(action) ?? false;

  if (action === "destructive_delete") {
    if (!mandate.allowDestructiveActions && !explicitlyApproved) {
      return {
        allowed: false,
        reason: "Acțiunile distructive necesită confirmare explicită umană (Human Control).",
      };
    }
  }

  if (action === "device_access" && !mandate.allowDeviceAccess && !explicitlyApproved) {
    return {
      allowed: false,
      reason: "Accesul la resursele telefonului este dezactivat în mandatul de permisiuni.",
    };
  }

  if (
    (action === "send_external_email" || action === "create_calendar_event") &&
    !mandate.allowExternalWrites &&
    !explicitlyApproved
  ) {
    return {
      allowed: false,
      reason: "Scrierea externă în Google Workspace necesită activarea permisiunii sau token OAuth activ.",
    };
  }

  if (action === "web_research" && !mandate.allowWebResearch) {
    return {
      allowed: false,
      reason: "Cercetarea web este dezactivată (mod strict offline).",
    };
  }

  return { allowed: true };
}

export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

export interface ResearchRateLimiterOptions {
  cooldownMs?: number;
  maxUniqueQueriesPerWindow?: number;
  windowMs?: number;
}

export class ResearchRateLimiter {
  private readonly cooldownMs: number;
  private readonly maxUniqueQueriesPerWindow: number;
  private readonly windowMs: number;
  private readonly lastQueryTimes = new Map<string, number>();
  private recentTimestamps: number[] = [];

  constructor(opts: ResearchRateLimiterOptions = {}) {
    this.cooldownMs = opts.cooldownMs ?? 12_000;
    this.maxUniqueQueriesPerWindow = opts.maxUniqueQueriesPerWindow ?? 24;
    this.windowMs = opts.windowMs ?? 60_000;
  }

  public checkAndRecord(signature: string, now = Date.now()): { allowed: boolean; retryAfterMs?: number; reason?: string } {
    const normalized = signature.trim().toLowerCase();
    const last = this.lastQueryTimes.get(normalized);
    if (last && now - last < this.cooldownMs) {
      const retryAfterMs = this.cooldownMs - (now - last);
      return {
        allowed: false,
        retryAfterMs,
        reason: `Interogarea „${signature.slice(0, 48)}” a fost rulată recent. Așteaptă ${Math.ceil(retryAfterMs / 1000)}s pentru a evita costurile redundante.`,
      };
    }

    this.recentTimestamps = this.recentTimestamps.filter((ts) => now - ts <= this.windowMs);
    if (this.recentTimestamps.length >= this.maxUniqueQueriesPerWindow) {
      return {
        allowed: false,
        retryAfterMs: 10_000,
        reason: `Limita de siguranță (${this.maxUniqueQueriesPerWindow} cercetări/minut) a fost atinsă.`,
      };
    }

    this.lastQueryTimes.set(normalized, now);
    this.recentTimestamps.push(now);
    return { allowed: true };
  }
}

export const defaultResearchRateLimiter = new ResearchRateLimiter();

export interface UnknownCostCall {
  model: string;
  timestamp: string;
  tokensIn: number;
  tokensOut: number;
  audioInSeconds: number;
  audioOutSeconds: number;
}

export interface PersistedBudgetLedger {
  monthKey: string;
  dateKey: string;
  monthlySpentEur: number;
  dailySpentEur: number;
  dailyLiveVoiceSeconds: number;
  totalCalls: number;
  totalTokensIn: number;
  totalTokensOut: number;
  totalAudioInSeconds: number;
  totalAudioOutSeconds: number;
  blockedCalls: number;
  unknownCalls: UnknownCostCall[];
  perAgentDailySpend: Record<string, number>;
}

export class CostBudgetGuard {
  private config: BudgetConfig;
  private monthKey: string;
  private dateKey: string;
  private monthlySpentEur = 0;
  private dailySpentEur = 0;
  private dailyLiveVoiceSeconds = 0;
  private totalCalls = 0;
  private totalTokensIn = 0;
  private totalTokensOut = 0;
  private totalAudioInSeconds = 0;
  private totalAudioOutSeconds = 0;
  private blockedCalls = 0;
  private unknownCalls: UnknownCostCall[] = [];
  private readonly perTaskSpend = new Map<string, number>();
  private readonly perAgentDailySpend = new Map<string, number>();
  private readonly ledgerFilePath: string | null;

  constructor(config?: Partial<BudgetConfig> & { ledgerFilePath?: string | null }) {
    const monthlyDefault = config?.monthlyCeilingEur ?? 6;
    const maxApproved = config?.maxApprovedMonthlyCeilingEur ?? 10;
    const approved = Boolean(config?.userApprovedExtendedCeiling);
    const cappedMonthly = Math.min(monthlyDefault, approved ? maxApproved : 6);
    const proportionalDaily = Number((cappedMonthly / 30).toFixed(2));

    this.config = {
      monthlyCeilingEur: cappedMonthly,
      maxApprovedMonthlyCeilingEur: maxApproved,
      dailyCeilingEur: config?.dailyCeilingEur ?? proportionalDaily,
      perTaskCeilingEur: config?.perTaskCeilingEur ?? 0.25,
      perAgentDailyCeilingEur: config?.perAgentDailyCeilingEur ?? 1.5,
      totalProjectCeilingEur: config?.totalProjectCeilingEur ?? 300,
      devCloudBudgetEur: config?.devCloudBudgetEur ?? config?.totalProjectCeilingEur ?? 300,
      userApprovedExtendedCeiling: approved,
      maxLiveVoiceSecondsPerDay: config?.maxLiveVoiceSecondsPerDay ?? 600, // 10 minutes default
    };
    this.monthKey = this.currentMonthKey();
    this.dateKey = this.todayKey();
    this.ledgerFilePath = config?.ledgerFilePath ?? null;
    this.loadLedgerFromDiskOrSync();
  }

  private currentMonthKey(): string {
    return new Date().toISOString().slice(0, 7);
  }

  private todayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private rollPeriodIfNeeded(): void {
    const nowMonth = this.currentMonthKey();
    const today = this.todayKey();
    let changed = false;

    if (nowMonth !== this.monthKey) {
      this.monthKey = nowMonth;
      this.monthlySpentEur = 0;
      this.totalCalls = 0;
      this.totalTokensIn = 0;
      this.totalTokensOut = 0;
      this.totalAudioInSeconds = 0;
      this.totalAudioOutSeconds = 0;
      this.blockedCalls = 0;
      changed = true;
    }

    if (today !== this.dateKey) {
      this.dateKey = today;
      this.dailySpentEur = 0;
      this.dailyLiveVoiceSeconds = 0;
      this.perTaskSpend.clear();
      this.perAgentDailySpend.clear();
      changed = true;
    }

    if (changed) {
      this.saveLedgerToFirestoreAndDisk();
    }
  }

  private loadLedgerFromDiskOrSync(): void {
    try {
      if (this.ledgerFilePath && typeof process !== "undefined" && process.versions?.node) {
        const fs = (process as any).getBuiltinModule?.("node:fs") || require("fs");
        if (fs.existsSync(this.ledgerFilePath)) {
          const raw = fs.readFileSync(this.ledgerFilePath, "utf-8");
          const parsed = JSON.parse(raw) as Partial<PersistedBudgetLedger>;
          if (parsed.monthKey === this.monthKey) {
            this.monthlySpentEur = Number(parsed.monthlySpentEur || 0);
          }
          if (parsed.dateKey === this.dateKey) {
            this.dailySpentEur = Number(parsed.dailySpentEur || 0);
            this.dailyLiveVoiceSeconds = Number(parsed.dailyLiveVoiceSeconds || 0);
            this.totalCalls = Number(parsed.totalCalls || 0);
            this.totalTokensIn = Number(parsed.totalTokensIn || 0);
            this.totalTokensOut = Number(parsed.totalTokensOut || 0);
            this.totalAudioInSeconds = Number(parsed.totalAudioInSeconds || 0);
            this.totalAudioOutSeconds = Number(parsed.totalAudioOutSeconds || 0);
            this.blockedCalls = Number(parsed.blockedCalls || 0);
            this.unknownCalls = Array.isArray(parsed.unknownCalls) ? parsed.unknownCalls : [];
          }
        }
      }
    } catch {}

    void this.loadFromFirestore().catch(() => {});
  }

  private async loadFromFirestore(): Promise<void> {
    if (!db || !doc || !getDoc) return;
    try {
      const dayDocRef = doc(db, "cost_ledger", `day_${this.dateKey}`);
      const snap = await getDoc(dayDocRef);
      if (snap.exists()) {
        const data = snap.data() as PersistedBudgetLedger;
        if (data.dateKey === this.dateKey) {
          this.dailySpentEur = Number(data.dailySpentEur || this.dailySpentEur);
          this.dailyLiveVoiceSeconds = Number(data.dailyLiveVoiceSeconds || this.dailyLiveVoiceSeconds);
          this.totalCalls = Number(data.totalCalls || this.totalCalls);
          this.totalTokensIn = Number(data.totalTokensIn || this.totalTokensIn);
          this.totalTokensOut = Number(data.totalTokensOut || this.totalTokensOut);
          this.totalAudioInSeconds = Number(data.totalAudioInSeconds || this.totalAudioInSeconds);
          this.totalAudioOutSeconds = Number(data.totalAudioOutSeconds || this.totalAudioOutSeconds);
          this.blockedCalls = Number(data.blockedCalls || this.blockedCalls);
          if (Array.isArray(data.unknownCalls)) {
            this.unknownCalls = data.unknownCalls;
          }
        }
      }

      const monthDocRef = doc(db, "cost_ledger", `month_${this.monthKey}`);
      const monthSnap = await getDoc(monthDocRef);
      if (monthSnap.exists()) {
        const mData = monthSnap.data() as PersistedBudgetLedger;
        if (mData.monthKey === this.monthKey) {
          this.monthlySpentEur = Number(mData.monthlySpentEur || this.monthlySpentEur);
        }
      }
    } catch {}
  }

  private saveLedgerToFirestoreAndDisk(): void {
    const payload: PersistedBudgetLedger = {
      monthKey: this.monthKey,
      dateKey: this.dateKey,
      monthlySpentEur: this.monthlySpentEur,
      dailySpentEur: this.dailySpentEur,
      dailyLiveVoiceSeconds: this.dailyLiveVoiceSeconds,
      totalCalls: this.totalCalls,
      totalTokensIn: this.totalTokensIn,
      totalTokensOut: this.totalTokensOut,
      totalAudioInSeconds: this.totalAudioInSeconds,
      totalAudioOutSeconds: this.totalAudioOutSeconds,
      blockedCalls: this.blockedCalls,
      unknownCalls: this.unknownCalls,
      perAgentDailySpend: Object.fromEntries(this.perAgentDailySpend.entries()),
    };

    try {
      if (this.ledgerFilePath && typeof process !== "undefined" && process.versions?.node) {
        const fs = (process as any).getBuiltinModule?.("node:fs") || require("fs");
        const path = (process as any).getBuiltinModule?.("node:path") || require("path");
        fs.mkdirSync(path.dirname(this.ledgerFilePath), { recursive: true });
        fs.writeFileSync(this.ledgerFilePath, JSON.stringify(payload, null, 2), "utf-8");
      }
    } catch {}

    if (db && doc && setDoc) {
      void setDoc(doc(db, "cost_ledger", `day_${this.dateKey}`), payload, { merge: true }).catch(() => {});
      void setDoc(
        doc(db, "cost_ledger", `month_${this.monthKey}`),
        { monthKey: this.monthKey, monthlySpentEur: this.monthlySpentEur, updatedAt: new Date().toISOString() },
        { merge: true }
      ).catch(() => {});
    }
  }

  /** Starea de persistat (lună + zi), pentru stocări externe (ex. Firestore prin firebase-admin pe server). */
  public exportLedger(): PersistedBudgetLedger {
    return {
      monthKey: this.monthKey,
      dateKey: this.dateKey,
      monthlySpentEur: this.monthlySpentEur,
      dailySpentEur: this.dailySpentEur,
      dailyLiveVoiceSeconds: this.dailyLiveVoiceSeconds,
      totalCalls: this.totalCalls,
      totalTokensIn: this.totalTokensIn,
      totalTokensOut: this.totalTokensOut,
      totalAudioInSeconds: this.totalAudioInSeconds,
      totalAudioOutSeconds: this.totalAudioOutSeconds,
      blockedCalls: this.blockedCalls,
      unknownCalls: this.unknownCalls,
      perAgentDailySpend: Object.fromEntries(this.perAgentDailySpend.entries()),
    };
  }

  /**
   * Readuce cheltuielile salvate (după repornire). Păstrează valoarea mai mare: nu „uită” niciodată costuri.
   * Ignoră datele altei luni/zile.
   */
  public importLedger(p: Partial<PersistedBudgetLedger> | null | undefined): void {
    if (!p) return;
    if (p.monthKey === this.monthKey) this.monthlySpentEur = Math.max(this.monthlySpentEur, Number(p.monthlySpentEur || 0));
    if (p.dateKey === this.dateKey) {
      this.dailySpentEur = Math.max(this.dailySpentEur, Number(p.dailySpentEur || 0));
      this.dailyLiveVoiceSeconds = Math.max(this.dailyLiveVoiceSeconds, Number(p.dailyLiveVoiceSeconds || 0));
      this.totalCalls = Math.max(this.totalCalls, Number(p.totalCalls || 0));
      this.blockedCalls = Math.max(this.blockedCalls, Number(p.blockedCalls || 0));
    }
  }

  public approveMonthlyCeiling(targetEur: number, userApproved: boolean): { ok: boolean; ceilingEur: number; message: string } {
    if (!Number.isFinite(targetEur) || targetEur < 0) {
      return { ok: false, ceilingEur: this.config.monthlyCeilingEur, message: "Valoare invalidă de buget." };
    }
    if (targetEur > 6 && !userApproved) {
      return {
        ok: false,
        ceilingEur: this.config.monthlyCeilingEur,
        message: "Depășirea plafonului implicit de 6 EUR/lună (≈ 30 lei) necesită aprobare explicită a utilizatorului.",
      };
    }
    const clamped = Math.min(targetEur, this.config.maxApprovedMonthlyCeilingEur);
    this.config.userApprovedExtendedCeiling = userApproved && clamped > 6;
    this.config.monthlyCeilingEur = clamped;
    this.config.dailyCeilingEur = Number((clamped / 30).toFixed(2));
    return {
      ok: true,
      ceilingEur: clamped,
      message: `Plafon lunar runtime stabilit la ${clamped} EUR/lună (plafon zilnic: ${this.config.dailyCeilingEur} EUR/zi; maxim aprobat: ${this.config.maxApprovedMonthlyCeilingEur} EUR/lună).`,
    };
  }

  public updateConfig(next: Partial<BudgetConfig>): void {
    this.config = { ...this.config, ...next };
  }

  public canSpendLiveVoice(additionalSeconds = 0): { allowed: boolean; reason?: string } {
    this.rollPeriodIfNeeded();
    const maxSecs = this.config.maxLiveVoiceSecondsPerDay ?? 600;
    if (this.dailyLiveVoiceSeconds + additionalSeconds > maxSecs) {
      return {
        allowed: false,
        reason: "Plafonul zilnic de 10 minute pentru vocea live a fost atins. Sesiunea se închide.",
      };
    }
    return { allowed: true };
  }

  public canSpend(
    estimatedEur: number,
    taskId?: string,
    taskCeilingOverrideEur?: number,
    agentId?: string
  ): { allowed: boolean; reason?: string } {
    this.rollPeriodIfNeeded();
    if (estimatedEur <= 0) return { allowed: true };

    const activeMonthlyCap = this.config.userApprovedExtendedCeiling
      ? Math.min(this.config.monthlyCeilingEur, this.config.maxApprovedMonthlyCeilingEur)
      : Math.min(this.config.monthlyCeilingEur, 6);

    if (this.monthlySpentEur + estimatedEur > activeMonthlyCap) {
      this.blockedCalls += 1;
      this.saveLedgerToFirestoreAndDisk();
      return {
        allowed: false,
        reason: `Plafonul lunar runtime (${activeMonthlyCap} EUR/lună) a fost atins. Comutare pe mod degradat (fără model AI).`,
      };
    }

    if (this.dailySpentEur + estimatedEur > this.config.dailyCeilingEur) {
      this.blockedCalls += 1;
      this.saveLedgerToFirestoreAndDisk();
      return {
        allowed: false,
        reason: `Plafonul zilnic de cost (${this.config.dailyCeilingEur} EUR) a fost atins. Comutare pe mod degradat (fără model AI).`,
      };
    }

    if (agentId) {
      const currentAgentSpend = this.perAgentDailySpend.get(agentId) ?? 0;
      if (currentAgentSpend + estimatedEur > this.config.perAgentDailyCeilingEur) {
        this.blockedCalls += 1;
        this.saveLedgerToFirestoreAndDisk();
        return {
          allowed: false,
          reason: `Plafonul zilnic pentru sub-agentul „${agentId}” (${this.config.perAgentDailyCeilingEur} EUR) a fost atins.`,
        };
      }
    }

    const taskCeiling = taskCeilingOverrideEur ?? this.config.perTaskCeilingEur;
    if (taskId) {
      const currentTaskSpend = this.perTaskSpend.get(taskId) ?? 0;
      if (currentTaskSpend + estimatedEur > taskCeiling) {
        this.blockedCalls += 1;
        this.saveLedgerToFirestoreAndDisk();
        return {
          allowed: false,
          reason: `Plafonul de cost pe sarcină (${taskCeiling} EUR) a fost depășit.`,
        };
      }
    }

    return { allowed: true };
  }

  public recordUsage(params: {
    tokensIn?: number;
    tokensOut?: number;
    model?: string;
    audioInSeconds?: number;
    audioOutSeconds?: number;
    costPer1MTokensEur?: number;
    taskId?: string;
    agentId?: string;
  }): number {
    this.rollPeriodIfNeeded();
    const tokensIn = Math.max(0, params.tokensIn ?? 0);
    const tokensOut = Math.max(0, params.tokensOut ?? 0);
    const audioInSecs = Math.max(0, params.audioInSeconds ?? 0);
    const audioOutSecs = Math.max(0, params.audioOutSeconds ?? 0);

    const audioInTokens = audioInSecs * 25;
    const audioOutTokens = audioOutSecs * 25;

    let cost = 0;
    if (params.model) {
      const calc = calculateCostEur(
        params.model,
        tokensIn,
        tokensOut,
        audioInTokens,
        audioOutTokens
      );
      if (calc.costEur !== null) {
        cost = calc.costEur;
      } else {
        this.unknownCalls.push({
          model: params.model,
          timestamp: new Date().toISOString(),
          tokensIn,
          tokensOut,
          audioInSeconds: audioInSecs,
          audioOutSeconds: audioOutSecs,
        });
      }
    } else if (params.costPer1MTokensEur !== undefined) {
      const totalTokens = tokensIn + tokensOut + audioInTokens + audioOutTokens;
      cost = Number(((totalTokens / 1_000_000) * Math.max(0, params.costPer1MTokensEur)).toFixed(6));
    }

    this.totalCalls += 1;
    this.totalTokensIn += tokensIn + audioInTokens;
    this.totalTokensOut += tokensOut + audioOutTokens;
    this.totalAudioInSeconds += audioInSecs;
    this.totalAudioOutSeconds += audioOutSecs;
    this.dailyLiveVoiceSeconds += audioInSecs + audioOutSecs;

    if (cost > 0) {
      this.monthlySpentEur = Number((this.monthlySpentEur + cost).toFixed(6));
      this.dailySpentEur = Number((this.dailySpentEur + cost).toFixed(6));
    }

    if (params.taskId && cost > 0) {
      this.perTaskSpend.set(
        params.taskId,
        Number(((this.perTaskSpend.get(params.taskId) ?? 0) + cost).toFixed(6))
      );
    }
    if (params.agentId && cost > 0) {
      this.perAgentDailySpend.set(
        params.agentId,
        Number(((this.perAgentDailySpend.get(params.agentId) ?? 0) + cost).toFixed(6))
      );
    }

    this.saveLedgerToFirestoreAndDisk();
    return cost;
  }

  public getBudgetApiSummary() {
    this.rollPeriodIfNeeded();
    return {
      costAzi: this.dailySpentEur,
      costLunaAsta: this.monthlySpentEur,
      minuteVoceAzi: Number((this.dailyLiveVoiceSeconds / 60).toFixed(2)),
      plafoanele: {
        monthlyCeilingEur: this.config.monthlyCeilingEur,
        dailyCeilingEur: this.config.dailyCeilingEur,
        maxLiveVoiceMinutesPerDay: (this.config.maxLiveVoiceSecondsPerDay ?? 600) / 60,
      },
      apeluriNecunoscute: this.unknownCalls,
    };
  }

  public getSnapshot(): BudgetSnapshot {
    this.rollPeriodIfNeeded();
    const activeMonthlyCap = this.config.userApprovedExtendedCeiling
      ? Math.min(this.config.monthlyCeilingEur, this.config.maxApprovedMonthlyCeilingEur)
      : Math.min(this.config.monthlyCeilingEur, 6);
    return {
      monthKey: this.monthKey,
      dateKey: this.dateKey,
      monthlyCeilingEur: activeMonthlyCap,
      maxApprovedMonthlyCeilingEur: this.config.maxApprovedMonthlyCeilingEur,
      dailyCeilingEur: this.config.dailyCeilingEur,
      perTaskCeilingEur: this.config.perTaskCeilingEur,
      perAgentDailyCeilingEur: this.config.perAgentDailyCeilingEur,
      totalProjectCeilingEur: this.config.totalProjectCeilingEur,
      devCloudBudgetEur: this.config.devCloudBudgetEur,
      monthlySpentEur: this.monthlySpentEur,
      dailySpentEur: this.dailySpentEur,
      totalCalls: this.totalCalls,
      totalTokensIn: this.totalTokensIn,
      totalTokensOut: this.totalTokensOut,
      blockedCalls: this.blockedCalls,
      remainingMonthlyEur: Number(Math.max(0, activeMonthlyCap - this.monthlySpentEur).toFixed(6)),
      remainingDailyEur: Number(Math.max(0, this.config.dailyCeilingEur - this.dailySpentEur).toFixed(6)),
      userApprovedExtendedCeiling: Boolean(this.config.userApprovedExtendedCeiling),
    };
  }
}

const defaultLedgerPath =
  typeof process !== "undefined" && process.versions?.node
    ? `${process.cwd()}/.ap-agent-data/budget-ledger.json`
    : null;

export const defaultBudgetGuard = new CostBudgetGuard({
  monthlyCeilingEur:
    typeof process !== "undefined" && Number(process.env?.AP_MONTHLY_BUDGET_EUR) > 0
      ? Number(process.env.AP_MONTHLY_BUDGET_EUR)
      : 6,
  maxApprovedMonthlyCeilingEur: 10,
  dailyCeilingEur:
    typeof process !== "undefined" && Number(process.env?.AP_DAILY_BUDGET_EUR) > 0
      ? Number(process.env.AP_DAILY_BUDGET_EUR)
      : 0.2,
  perTaskCeilingEur: 0.25,
  perAgentDailyCeilingEur: 1.5,
  totalProjectCeilingEur: 300,
  devCloudBudgetEur: 300,
  userApprovedExtendedCeiling:
    typeof process !== "undefined" && process.env?.AP_APPROVE_EXTENDED_BUDGET === "true",
  ledgerFilePath: defaultLedgerPath,
});
