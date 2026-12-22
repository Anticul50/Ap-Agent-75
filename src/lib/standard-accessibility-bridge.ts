/**
 * AP AGENT — AP STANDARD ACCESSIBILITY SPECIFICATION & BRIDGE (APS-ACCESSIBILITY-016)
 *
 * Implements the TypeScript specification, local Romanian voice command router,
 * WCAG contrast calculator, component/interface accessibility auditor (AURA-A11Y-001–008),
 * and feature matrix for APStandardAccessibility (module 016).
 *
 * Normative & Honesty Notes:
 * - Internal normative authority reference: Accessibility Manifest v1.1.1 -> AccessPower Standard v1.0.0
 *   (full canonical mapping remains pending; identifiers `AURA-A11Y-001–008` are provisional technical IDs).
 * - Per Access Power Craft rules, missing evidence is recorded as `INSUFFICIENT_EVIDENCE`, never `PASS`,
 *   and automated checks alone never grant full conformity (`conformityClaimAllowed: false`).
 * - The corresponding Kotlin module (`com.accesspower.aura.voice.APStandardAccessibility`) is an Android
 *   architecture specification and has not been compiled with Gradle or executed on Android hardware.
 */

export type APAccessibilityMode =
  | "STANDARD"
  | "VOICE_FIRST"
  | "HANDS_FREE"
  | "ONE_HAND"
  | "SCREEN_READER"
  | "SWITCH_ACCESS"
  | "CUSTOM";

export type APHandPreference = "LEFT" | "RIGHT" | "BOTH";

export type APFeedbackChannel = "VISUAL" | "VOICE" | "HAPTIC" | "SCREEN_READER";

export type APAccessibilitySeverity = "INFORMATION" | "WARNING" | "MAJOR" | "CRITICAL";

export type APAccessibilityResult =
  | "PASS"
  | "FAIL"
  | "NOT_TESTED"
  | "NOT_APPLICABLE"
  | "INSUFFICIENT_EVIDENCE";

export type APAccessibleVoiceAction =
  | "ACTIVATE"
  | "INTERRUPT"
  | "STOP_LISTENING"
  | "REPEAT_LAST_RESPONSE"
  | "OPEN_SETTINGS"
  | "CONFIRM_PENDING_ACTION"
  | "CANCEL_PENDING_ACTION";

export interface APAccessibilityProfile {
  mode: APAccessibilityMode;
  language: string;
  handPreference: APHandPreference;
  voiceFeedbackEnabled: boolean;
  visualFeedbackEnabled: boolean;
  hapticFeedbackEnabled: boolean;
  screenReaderFeedbackEnabled: boolean;
  handsFreeEnabled: boolean;
  oneHandEnabled: boolean;
  highContrastEnabled: boolean;
  reducedMotionEnabled: boolean;
  captionsEnabled: boolean;
  transcriptEnabled: boolean;
  speechRate: number;
  speechVolume: number;
  textScale: number;
  minimumTouchTargetDp: number;
  interactionTimeoutMs: number;
  extendedResponseTime: boolean;
  confirmationForSensitiveActions: boolean;
  allowVoiceInterruption: boolean;
}

export interface APAccessibilityEnvironment {
  accessibilityEnabled: boolean;
  touchExplorationEnabled: boolean;
  enabledAccessibilityServices: string[];
  systemFontScale: number;
  systemReducedMotion: boolean;
  recommendedTimeoutMs: number;
  vibrationAvailable: boolean;
}

export interface APAccessibilityAnnouncement {
  text: string;
  channels: APFeedbackChannel[];
  priority: number;
  timestampMs: number;
}

export interface APAccessibilityIssue {
  requirementId: string;
  componentId: string;
  description: string;
  severity: APAccessibilitySeverity;
  result: APAccessibilityResult;
  evidence: string | null;
  externalReference: string | null;
}

export interface APAccessibilityComponent {
  id: string;
  accessibleName: string | null;
  interactive: boolean;
  widthDp: number;
  heightDp: number;
  foregroundColor?: number | null;
  backgroundColor?: number | null;
  largeText?: boolean;
  keyboardAccessible?: boolean | null;
  screenReaderAccessible?: boolean | null;
  alternativeInteractionAvailable?: boolean | null;
  focusVisible?: boolean | null;
  usesColorOnly?: boolean | null;
}

export interface APAccessibilityAudit {
  timestampMs: number;
  standardReference: string;
  evaluatedComponents: number;
  issues: APAccessibilityIssue[];
  automatedChecksPassed: number;
  automatedChecksFailed: number;
  unverifiedChecks: number;
  releaseBlocked: boolean;
  conformityClaimAllowed: false;
}

export interface APAccessibleVoiceCommandEntry {
  phrases: readonly string[];
  action: APAccessibleVoiceAction;
  description: string;
}

export const DEFAULT_AP_ACCESSIBILITY_PROFILE: APAccessibilityProfile = {
  mode: "VOICE_FIRST",
  language: "ro-RO",
  handPreference: "BOTH",
  voiceFeedbackEnabled: true,
  visualFeedbackEnabled: true,
  hapticFeedbackEnabled: true,
  screenReaderFeedbackEnabled: true,
  handsFreeEnabled: false,
  oneHandEnabled: false,
  highContrastEnabled: false,
  reducedMotionEnabled: false,
  captionsEnabled: true,
  transcriptEnabled: true,
  speechRate: 1.0,
  speechVolume: 1.0,
  textScale: 1.0,
  minimumTouchTargetDp: 48,
  interactionTimeoutMs: 60_000,
  extendedResponseTime: true,
  confirmationForSensitiveActions: true,
  allowVoiceInterruption: true,
};

export const AP_ACCESSIBLE_VOICE_COMMANDS: readonly APAccessibleVoiceCommandEntry[] = [
  {
    phrases: ["hei aura", "hei ap", "activează aura"],
    action: "ACTIVATE",
    description: "Activează conversația vocală local.",
  },
  {
    phrases: ["oprește răspunsul", "întrerupe", "stop"],
    action: "INTERRUPT",
    description: "Întrerupe imediat răspunsul curent.",
  },
  {
    phrases: ["oprește microfonul", "nu mai asculta"],
    action: "STOP_LISTENING",
    description: "Oprește capturarea audio și ascultarea.",
  },
  {
    phrases: ["repetă", "repetă răspunsul"],
    action: "REPEAT_LAST_RESPONSE",
    description: "Repetă ultimul răspuns al asistentului.",
  },
  {
    phrases: ["deschide setările", "setări accesibilitate"],
    action: "OPEN_SETTINGS",
    description: "Deschide profilul și configurarea accesibilității APS.",
  },
  {
    phrases: ["confirmă acțiunea"],
    action: "CONFIRM_PENDING_ACTION",
    description: "Solicită confirmarea acțiunii sensibile aflate în așteptare.",
  },
  {
    phrases: ["anulează", "anulează acțiunea"],
    action: "CANCEL_PENDING_ACTION",
    description: "Anulează acțiunea aflată în așteptare.",
  },
];

export const AP_ACCESSIBILITY_ANDROID_PERMISSIONS: readonly string[] = [
  "android.permission.VIBRATE",
  "android.permission.RECORD_AUDIO",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_MICROPHONE",
];

export const AP_ACCESSIBILITY_FEATURE_MATRIX = [
  { feature: "Profil individual de accesibilitate", stage: "Cod redactat" },
  { feature: "Persistență locală a preferințelor", stage: "Cod redactat" },
  { feature: "Detectarea serviciilor de accesibilitate Android", stage: "Cod redactat" },
  { feature: "Comenzi vocale locale", stage: "Cod redactat" },
  { feature: "Feedback haptic", stage: "Cod redactat" },
  { feature: "Feedback vocal", stage: "Adaptor" },
  { feature: "Feedback vizual", stage: "Adaptor" },
  { feature: "Detectarea preferințelor de animație", stage: "Cod redactat" },
  { feature: "Calculul contrastului", stage: "Cod redactat" },
  { feature: "Auditarea dimensiunii controalelor", stage: "Cod redactat" },
  { feature: "Verificarea numelor accesibile", stage: "Cod redactat" },
  { feature: "Operare cu o singură mână", stage: "Necesită integrare UI" },
  { feature: "Hands Free", stage: "Necesită validare vocală" },
  { feature: "TalkBack", stage: "Necesită testare" },
  { feature: "Switch Access", stage: "Necesită testare" },
  { feature: "Android Accessibility Test Framework", stage: "Necesită integrare" },
  { feature: "AP Evidence Registry", stage: "Necesită integrare" },
  { feature: "Conformitate integrală APS", stage: "Nedemonstrată" },
] as const;

export function normalizeAccessibilityVoiceCommand(transcript: string): string {
  return transcript
    .toLocaleLowerCase("ro")
    .trim()
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchLocalAccessibilityVoiceCommand(
  transcript: string
): APAccessibleVoiceAction | null {
  const normalized = normalizeAccessibilityVoiceCommand(transcript);
  if (!normalized) return null;
  for (const entry of AP_ACCESSIBLE_VOICE_COMMANDS) {
    if (entry.phrases.includes(normalized)) {
      return entry.action;
    }
  }
  return null;
}

export function parseHexColorToArgbInt(color: string | number): number {
  if (typeof color === "number") return color >>> 0;
  const clean = color.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return (0xff000000 | parseInt(clean, 16)) >>> 0;
  }
  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    return parseInt(clean, 16) >>> 0;
  }
  throw new Error(`Culoare invalidă pentru calculul contrastului: ${color}`);
}

export function relativeLuminance(argbColor: number): number {
  const linear = (channel: number): number => {
    const v = channel / 255.0;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const r = linear((argbColor >>> 16) & 0xff);
  const g = linear((argbColor >>> 8) & 0xff);
  const b = linear(argbColor & 0xff);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function calculateColorContrastRatio(
  foreground: string | number,
  background: string | number
): number {
  const fg = parseHexColorToArgbInt(foreground);
  const bg = parseHexColorToArgbInt(background);
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function evaluateWcagContrast(foreground: string | number, background: string | number) {
  const ratio = calculateColorContrastRatio(foreground, background);
  return {
    ratio,
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3.0,
    aaaNormal: ratio >= 7.0,
    aaaLarge: ratio >= 4.5,
    pairOnlyDisclaimer:
      "Rezultatul evaluează exclusiv contrastul perechii de culori, nu conformitatea întregii aplicații.",
  };
}

export function auditAccessibilityComponent(
  component: APAccessibilityComponent,
  profile: APAccessibilityProfile = DEFAULT_AP_ACCESSIBILITY_PROFILE
): APAccessibilityIssue[] {
  const issues: APAccessibilityIssue[] = [];

  const recordCheck = (
    requirementId: string,
    description: string,
    passed: boolean | null | undefined,
    severity: APAccessibilitySeverity,
    externalReference: string | null = null,
    evidence: string | null = null
  ) => {
    const result: APAccessibilityResult =
      passed === true ? "PASS" : passed === false ? "FAIL" : "INSUFFICIENT_EVIDENCE";
    issues.push({
      requirementId,
      componentId: component.id,
      description,
      severity,
      result,
      evidence,
      externalReference,
    });
  };

  if (component.interactive) {
    recordCheck(
      "AURA-A11Y-001",
      "Nume accesibil pentru control",
      typeof component.accessibleName === "string" && component.accessibleName.trim().length > 0,
      "CRITICAL",
      "WCAG 4.1.2"
    );

    const minDp = profile.minimumTouchTargetDp;
    recordCheck(
      "AURA-A11Y-002",
      "Dimensiune minimă control Android",
      component.widthDp >= minDp && component.heightDp >= minDp,
      "MAJOR",
      null,
      `${component.widthDp} x ${component.heightDp} dp`
    );

    recordCheck(
      "AURA-A11Y-003",
      "Operare prin tastatură",
      component.keyboardAccessible,
      "CRITICAL",
      "WCAG 2.1.1"
    );

    recordCheck(
      "AURA-A11Y-004",
      "Compatibilitate cititor de ecran",
      component.screenReaderAccessible,
      "CRITICAL"
    );

    recordCheck(
      "AURA-A11Y-005",
      "Alternativă de interacțiune",
      component.alternativeInteractionAvailable,
      "MAJOR"
    );

    recordCheck(
      "AURA-A11Y-006",
      "Indicator vizibil de focus",
      component.focusVisible,
      "MAJOR",
      "WCAG 2.4.7"
    );
  }

  if (component.foregroundColor != null && component.backgroundColor != null) {
    const fgOpaque = ((component.foregroundColor >>> 24) & 0xff) === 255;
    const bgOpaque = ((component.backgroundColor >>> 24) & 0xff) === 255;
    const contrast =
      fgOpaque && bgOpaque
        ? calculateColorContrastRatio(component.foregroundColor, component.backgroundColor)
        : null;
    const minContrast = component.largeText ? 3.0 : 4.5;
    recordCheck(
      "AURA-A11Y-007",
      "Contrast text",
      contrast != null ? contrast >= minContrast : null,
      "MAJOR",
      "WCAG 1.4.3",
      contrast != null ? `${contrast.toFixed(2)}:1` : null
    );
  }

  recordCheck(
    "AURA-A11Y-008",
    "Informația nu depinde exclusiv de culoare",
    component.usesColorOnly != null ? !component.usesColorOnly : null,
    "MAJOR",
    "WCAG 1.4.1"
  );

  return issues;
}

export function auditAccessibilityInterface(
  components: readonly APAccessibilityComponent[],
  profile: APAccessibilityProfile = DEFAULT_AP_ACCESSIBILITY_PROFILE
): APAccessibilityAudit {
  const issues = components.flatMap((component) => auditAccessibilityComponent(component, profile));
  const automatedChecksPassed = issues.filter((i) => i.result === "PASS").length;
  const automatedChecksFailed = issues.filter((i) => i.result === "FAIL").length;
  const unverifiedChecks = issues.filter(
    (i) => i.result === "INSUFFICIENT_EVIDENCE" || i.result === "NOT_TESTED"
  ).length;

  const releaseBlocked =
    components.length === 0 ||
    issues.some(
      (i) =>
        (i.severity === "CRITICAL" || i.severity === "MAJOR") &&
        (i.result === "FAIL" || i.result === "INSUFFICIENT_EVIDENCE" || i.result === "NOT_TESTED")
    );

  return {
    timestampMs: Date.now(),
    standardReference: "AccessPower Standard v1.0.0 — mapping pending",
    evaluatedComponents: components.length,
    issues,
    automatedChecksPassed,
    automatedChecksFailed,
    unverifiedChecks,
    releaseBlocked,
    conformityClaimAllowed: false,
  };
}

export const STANDARD_ACCESSIBILITY_SPEC = {
  moduleId: "016",
  name: "AP Standard Accessibility",
  packageName: "com.accesspower.aura.voice",
  className: "APStandardAccessibility",
  normativeBaseline: "Accessibility Manifest v1.1.1 — FROZEN PUBLIC BASELINE",
  standardAuthority: "AccessPower Standard v1.0.0 (mapping pending)",
  provisionalRequirementIds: [
    "AURA-A11Y-001",
    "AURA-A11Y-002",
    "AURA-A11Y-003",
    "AURA-A11Y-004",
    "AURA-A11Y-005",
    "AURA-A11Y-006",
    "AURA-A11Y-007",
    "AURA-A11Y-008",
  ],
  externalReferences: ["WCAG 2.2 AA", "EN 301 549"],
  preferencesFile: "ap_standard_accessibility",
  minimumTouchTargetDpRange: { min: 48, options: [48, 56, 64, 72] },
  speechRateRange: { min: 0.5, max: 2.0 },
  textScaleRange: { min: 1.0, max: 2.5 },
  conformityClaimAllowedByAutomationAlone: false,
  local: true,
  apiCostEUR: 0.0,
} as const;

export function getStandardAccessibilitySummary(): string {
  return `Modulul 016 (${STANDARD_ACCESSIBILITY_SPEC.name}) implementează accesibilitatea transversală și autonomia (Voice First, Hands Free, One Hand, TalkBack, Switch Access, feedback visual/vocal/haptic, comenzi vocale locale și verificări WCAG/Android), separând strict execuția automată de declarația de conformitate (${STANDARD_ACCESSIBILITY_SPEC.standardAuthority}), la cost API 0 EUR.`;
}
