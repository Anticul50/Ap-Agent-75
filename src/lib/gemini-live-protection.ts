/**
 * AP AGENT — 028 P0 MANDATORY EXISTING VOICE INFRASTRUCTURE PROTECTION
 * NON-REGRESSION & GEMINI LIVE PRESERVATION DIRECTIVE
 *
 * Această directivă are prioritate absolută asupra tuturor modulelor 001–028
 * (inclusiv Clean Room, Red Team și refactorizări) în caz de conflict.
 *
 * Principii:
 * - PROTECT FIRST. EXTEND SECOND. VALIDATE CONTINUOUSLY. NEVER BREAK EXISTING FUNCTIONALITY.
 * - Infrastructura Gemini Live existentă rămâne PROTECTED BASELINE (nemodificată).
 * - Extensiile 028 (Universal Voice Engine + adaptoare opționale) sunt strict ADITIVE.
 * - Furnizorul implicit rămâne `"gemini-live-existing"`; niciun furnizor nou nu se activează automat.
 */

export const P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID = "gemini-live-existing" as const;

export const P0_PROTECTION_DIRECTIVE = {
  id: "028-P0-GEMINI-LIVE-PROTECTION",
  priority: "P0_OVERRIDES_001_TO_028",
  motto: "PROTECT FIRST. EXTEND SECOND. VALIDATE CONTINUOUSLY. NEVER BREAK EXISTING FUNCTIONALITY.",
  defaultVoiceProvider: P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
  additiveDevelopmentOnly: true,
  allowCleanRoomOrAutoRefactorOnProtectedFiles: false,
  allowAutoProviderSwitchOnRegistration: false,
  allowAutoPaidMigrationOnQuotaChange: false,
  preserveSingleAuraCognitiveCoreAndMemory: true,
  baselineManifestPath: "artifacts/p0-gemini-live/protected-baseline-manifest.json",
  baselineChecksumsPath: "artifacts/p0-gemini-live/SHA256SUMS",
} as const;

export interface P0ProtectedFileSpec {
  path: string;
  role: string;
  subsystem:
    | "BACKEND_LIVE_SESSION"
    | "LIVE_SDK_CLIENT"
    | "CLIENT_LIVE_HOOK"
    | "AUDIO_DUPLEX_GATE"
    | "VOICE_UI"
    | "VOICE_MODE_CONFIG"
    | "AURA_CORE_WIRING";
}

/**
 * Fișierele existente descoperite în repository care participă la infrastructura vocală Gemini Live.
 * Niciunul dintre aceste fișiere nu poate fi modificat fără autorizare explicită a utilizatorului.
 */
export const P0_PROTECTED_GEMINI_LIVE_FILES: readonly P0ProtectedFileSpec[] = [
  {
    path: "src/lib/live-client.ts",
    role: "Client @google/genai (v1beta) utilizat de infrastructura Gemini Live",
    subsystem: "LIVE_SDK_CLIENT",
  },
  {
    path: "server.ts",
    role: "Proxy WebSocket Gemini Live (`gemini-4-live` / `gemini-4-live-translate`, ro-RO, tools & sesiuni)",
    subsystem: "BACKEND_LIVE_SESSION",
  },
  {
    path: "src/hooks/use-gemini-live.ts",
    role: "Streaming audio bidirecțional, captură microfon, redare răspunsuri, reconnect și context AURA",
    subsystem: "CLIENT_LIVE_HOOK",
  },
  {
    path: "src/sdk/duplex-audio-gate.ts",
    role: "Control duplex audio și protecție ecou utilizată de use-gemini-live",
    subsystem: "AUDIO_DUPLEX_GATE",
  },
  {
    path: "src/components/LiveVoiceModal.tsx",
    role: "Interfața vocală existentă Gemini Live și controalele de conversație",
    subsystem: "VOICE_UI",
  },
  {
    path: "src/components/VoiceDiagnostics.tsx",
    role: "Diagnosticul sesiunilor vocale existente",
    subsystem: "VOICE_UI",
  },
  {
    path: "src/hooks/use-agent-voice.ts",
    role: "Integrarea vocii agentului cu interfața AURA",
    subsystem: "CLIENT_LIVE_HOOK",
  },
  {
    path: "src/lib/server-base.ts",
    role: "Rezolvarea adresei WebSocket (`wsUrl`) pentru conexiunea Gemini Live",
    subsystem: "CLIENT_LIVE_HOOK",
  },
  {
    path: "src/voice-hybrid/voice-mode.ts",
    role: "Configurația modului vocal existent",
    subsystem: "VOICE_MODE_CONFIG",
  },
  {
    path: "src/voice-hybrid/config.ts",
    role: "Configurația ordinii furnizorilor și timeout-urilor vocale",
    subsystem: "VOICE_MODE_CONFIG",
  },
  {
    path: "src/App.tsx",
    role: "Conectarea butonului vocal, LiveVoiceModal și nucleului cognitiv/memoriei AURA",
    subsystem: "AURA_CORE_WIRING",
  },
] as const;

export const P0_NON_REGRESSION_CHECKS = [
  { id: "NR-01", label: "Inițializarea Gemini Live" },
  { id: "NR-02", label: "Conectarea" },
  { id: "NR-03", label: "Activarea microfonului" },
  { id: "NR-04", label: "Conversația vocală" },
  { id: "NR-05", label: "Limba română" },
  { id: "NR-06", label: "Streamingul audio" },
  { id: "NR-07", label: "Redarea răspunsurilor" },
  { id: "NR-08", label: "Întreruperea răspunsurilor" },
  { id: "NR-09", label: "Continuitatea conversației" },
  { id: "NR-10", label: "Latența" },
  { id: "NR-11", label: "Accesibilitatea" },
  { id: "NR-12", label: "Accesul gratuit" },
] as const;

export const P0_MANDATORY_ACCEPTANCE_CRITERIA = [
  "geminiLiveContinuesWorking",
  "freeAccessUnmodified",
  "existingVoiceInfrastructureUnaffected",
  "noUnauthorizedCostsIntroduced",
  "additionalProvidersIndependentAndOptional",
  "userCanSelectDesiredProvider",
  "revertToGeminiLiveAvailable",
  "noFunctionalOrAccessibilityRegressions",
  "protectedFilesUnmodifiedWithoutAuthorization",
] as const;

export type P0AcceptanceCriterionKey = (typeof P0_MANDATORY_ACCEPTANCE_CRITERIA)[number];

export interface P0FrozenFileHash {
  path: string;
  role: string;
  subsystem: P0ProtectedFileSpec["subsystem"];
  sha256: string;
  sizeBytes: number;
}

export interface P0ProtectedBaselineManifest {
  directiveId: typeof P0_PROTECTION_DIRECTIVE.id;
  baselineStatus: "PROTECTED_BASELINE";
  generatedAtIso: string;
  gitRevision: string;
  detectedGeminiLiveConfig: {
    sdkPackage: "@google/genai";
    apiVersion: "v1beta";
    models: readonly ["gemini-4-live", "gemini-4-live-translate"];
    languageCode: "ro-RO";
    defaultVoiceName: "Charon";
    freeAccessPreserved: true;
  };
  protectedFiles: P0FrozenFileHash[];
}

export interface P0BaselineIntegrityResult {
  intact: boolean;
  checkedCount: number;
  missingFiles: string[];
  modifiedFiles: Array<{ path: string; expectedSha256: string; actualSha256: string }>;
}

/**
 * Verifică dacă un fișier face parte din PROTECTED BASELINE.
 * Clean Room, refactorizările automate și actualizările automate sunt blocate pe aceste fișiere.
 */
export function isProtectedGeminiLiveFile(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/").replace(/^\.\//, "");
  return P0_PROTECTED_GEMINI_LIVE_FILES.some((f) => f.path === normalized);
}

export function canModifyFileUnderP0(
  relativePath: string,
  options: { explicitUserAuthorization: boolean; operationType: "MANUAL_AUTHORIZED" | "CLEAN_ROOM" | "AUTO_REFACTOR" | "DEPENDENCY_UPDATE" }
): { allowed: boolean; reason: string } {
  if (!isProtectedGeminiLiveFile(relativePath)) {
    return { allowed: true, reason: "Fișierul nu aparține baseline-ului protejat Gemini Live." };
  }
  if (options.operationType !== "MANUAL_AUTHORIZED") {
    return {
      allowed: false,
      reason: `Operațiunea '${options.operationType}' este interzisă de directiva P0 asupra fișierului protejat '${relativePath}'.`,
    };
  }
  if (!options.explicitUserAuthorization) {
    return {
      allowed: false,
      reason: `Modificarea fișierului protejat '${relativePath}' este oprită până la autorizarea explicită a utilizatorului.`,
    };
  }
  return {
    allowed: true,
    reason: "Modificare permisă exclusiv în baza autorizării explicite a utilizatorului.",
  };
}

/**
 * Contract extern non-invaziv (Adapter / Facade) pentru registrul universal de furnizori vocali (028).
 * Gemini Live rămâne furnizor implicit protejat; furnizorii noi sunt opționali și independenți.
 */
export interface APUniversalVoiceProviderAdapter {
  readonly id: string;
  readonly displayName: string;
  readonly category: "PROTECTED_GEMINI_LIVE" | "OPTIONAL_CLOUD" | "OPTIONAL_LOCAL";
  readonly optional: boolean;
  readonly featureFlagKey: string;
  readonly preservesExistingFreeAccess: boolean;
  readonly isExternalFacade?: boolean;
}

export const P0_EXTERNAL_GEMINI_LIVE_FACADE: APUniversalVoiceProviderAdapter = {
  id: P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID,
  displayName: "Gemini Live (Infrastructură existentă protejată)",
  category: "PROTECTED_GEMINI_LIVE",
  optional: false,
  featureFlagKey: "voice.provider.gemini_live_existing",
  preservesExistingFreeAccess: true,
  isExternalFacade: true,
};

export const P0_OPTIONAL_EXTENSION_PROVIDER_IDS = [
  "openai-realtime",
  "elevenlabs",
  "grok-voice",
  "moshi",
  "personaplex",
  "qwen-voice",
  "groq-voice",
  "ap-voice-local",
] as const;

export class APProtectedUniversalVoiceRegistry {
  private readonly adapters = new Map<string, APUniversalVoiceProviderAdapter>([
    [P0_EXTERNAL_GEMINI_LIVE_FACADE.id, P0_EXTERNAL_GEMINI_LIVE_FACADE],
  ]);
  private activeProviderId: string = P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID;

  getDefaultProviderId(): typeof P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID {
    return P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID;
  }

  getActiveProviderId(): string {
    return this.activeProviderId;
  }

  listProviders(): APUniversalVoiceProviderAdapter[] {
    return Array.from(this.adapters.values());
  }

  /**
   * Înregistrează aditiv un furnizor opțional fără a modifica vreodată furnizorul implicit sau activ.
   */
  registerOptionalProvider(adapter: APUniversalVoiceProviderAdapter): { registered: boolean; reason: string } {
    if (adapter.id === P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID) {
      return {
        registered: false,
        reason: "Infrastructura Gemini Live existentă nu poate fi suprascrisă sau înlocuită.",
      };
    }
    if (!adapter.optional) {
      return {
        registered: false,
        reason: "Toți furnizorii noi trebuie să fie strict opționali (optional=true).",
      };
    }
    this.adapters.set(adapter.id, { ...adapter, optional: true });
    return {
      registered: true,
      reason: `Furnizor opțional '${adapter.id}' înregistrat aditiv; furnizorul implicit rămâne '${P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID}'.`,
    };
  }

  selectProvider(
    providerId: string,
    options: { explicitUserSelection: boolean; costGuardApproved: boolean }
  ): { switched: boolean; activeProviderId: string; reason: string } {
    const adapter = this.adapters.get(providerId);
    if (!adapter) {
      return {
        switched: false,
        activeProviderId: this.activeProviderId,
        reason: `Furnizorul '${providerId}' nu este înregistrat.`,
      };
    }

    if (providerId === P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID) {
      this.activeProviderId = P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID;
      return {
        switched: true,
        activeProviderId: this.activeProviderId,
        reason: "Revenit la furnizorul implicit protejat Gemini Live.",
      };
    }

    if (!options.explicitUserSelection) {
      return {
        switched: false,
        activeProviderId: this.activeProviderId,
        reason: `Activarea automată a furnizorului '${providerId}' este blocată de directiva P0.`,
      };
    }

    if (!options.costGuardApproved) {
      return {
        switched: false,
        activeProviderId: this.activeProviderId,
        reason: `Furnizorul opțional '${providerId}' necesită aprobare AP Cost Guard înainte de utilizare.`,
      };
    }

    this.activeProviderId = providerId;
    return {
      switched: true,
      activeProviderId: this.activeProviderId,
      reason: `Furnizorul opțional '${providerId}' a fost selectat explicit de utilizator.`,
    };
  }

  revertToGeminiLive(): { switched: true; activeProviderId: typeof P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID } {
    this.activeProviderId = P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID;
    return { switched: true, activeProviderId: P0_PROTECTED_GEMINI_LIVE_PROVIDER_ID };
  }

  handleFreeAccessAvailabilityChange(providerMessage: string): {
    userNotification: string;
    migratedAutomaticallyToPaid: false;
    activeProviderId: string;
  } {
    return {
      userNotification: `Accesul gratuit Gemini Live a raportat o modificare de disponibilitate/cotă (${providerMessage}). AURA NU a migrat automat la un serviciu plătit; poți decide explicit următorul pas.`,
      migratedAutomaticallyToPaid: false,
      activeProviderId: this.activeProviderId,
    };
  }
}

export type P0AcceptanceReportInput = Record<P0AcceptanceCriterionKey, boolean>;

export function evaluateP0ProtectionAcceptance(criteria: P0AcceptanceReportInput): {
  accepted: boolean;
  failedCriteria: P0AcceptanceCriterionKey[];
} {
  const failedCriteria = P0_MANDATORY_ACCEPTANCE_CRITERIA.filter((key) => !criteria[key]);
  return {
    accepted: failedCriteria.length === 0,
    failedCriteria,
  };
}

interface NodeFsLike {
  existsSync(p: string): boolean;
  readFileSync(p: string): Uint8Array;
  readFileSync(p: string, enc: "utf8"): string;
}

interface NodePathLike {
  join(...parts: string[]): string;
}

interface NodeCryptoLike {
  createHash(alg: "sha256"): { update(data: Uint8Array | string): { digest(enc: "hex"): string } };
}

function getNodeModules(): { fs: NodeFsLike; path: NodePathLike; crypto: NodeCryptoLike } | null {
  try {
    const proc = process as unknown as { getBuiltinModule?: (id: string) => unknown };
    if (typeof proc?.getBuiltinModule !== "function") return null;
    const fs = proc.getBuiltinModule("node:fs") as NodeFsLike | undefined;
    const path = proc.getBuiltinModule("node:path") as NodePathLike | undefined;
    const crypto = proc.getBuiltinModule("node:crypto") as NodeCryptoLike | undefined;
    if (!fs || !path || !crypto) return null;
    return { fs, path, crypto };
  } catch {
    return null;
  }
}

export function buildProtectedBaselineManifest(
  workspaceRoot = process.cwd(),
  gitRevision = "NO_GIT_COMMIT"
): P0ProtectedBaselineManifest {
  const node = getNodeModules();
  const protectedFiles: P0FrozenFileHash[] = [];

  if (node) {
    const { fs, path, crypto } = node;
    for (const spec of P0_PROTECTED_GEMINI_LIVE_FILES) {
      const full = path.join(workspaceRoot, spec.path);
      if (!fs.existsSync(full)) continue;
      const bytes = fs.readFileSync(full);
      const sha256 = crypto.createHash("sha256").update(bytes).digest("hex");
      protectedFiles.push({
        path: spec.path,
        role: spec.role,
        subsystem: spec.subsystem,
        sha256,
        sizeBytes: bytes.byteLength,
      });
    }
  }

  return {
    directiveId: P0_PROTECTION_DIRECTIVE.id,
    baselineStatus: "PROTECTED_BASELINE",
    generatedAtIso: new Date().toISOString(),
    gitRevision,
    detectedGeminiLiveConfig: {
      sdkPackage: "@google/genai",
      apiVersion: "v1beta",
      models: ["gemini-4-live", "gemini-4-live-translate"],
      languageCode: "ro-RO",
      defaultVoiceName: "Charon",
      freeAccessPreserved: true,
    },
    protectedFiles,
  };
}

export function verifyProtectedBaselineIntegrity(
  manifest: P0ProtectedBaselineManifest,
  workspaceRoot = process.cwd()
): P0BaselineIntegrityResult {
  const node = getNodeModules();
  if (!node) {
    return {
      intact: false,
      checkedCount: 0,
      missingFiles: ["Node filesystem API unavailable in browser runtime"],
      modifiedFiles: [],
    };
  }

  const { fs, path, crypto } = node;
  const missingFiles: string[] = [];
  const modifiedFiles: Array<{ path: string; expectedSha256: string; actualSha256: string }> = [];

  for (const entry of manifest.protectedFiles) {
    const full = path.join(workspaceRoot, entry.path);
    if (!fs.existsSync(full)) {
      missingFiles.push(entry.path);
      continue;
    }
    const actualSha256 = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
    if (actualSha256 !== entry.sha256) {
      modifiedFiles.push({
        path: entry.path,
        expectedSha256: entry.sha256,
        actualSha256,
      });
    }
  }

  return {
    intact: missingFiles.length === 0 && modifiedFiles.length === 0 && manifest.protectedFiles.length > 0,
    checkedCount: manifest.protectedFiles.length,
    missingFiles,
    modifiedFiles,
  };
}
