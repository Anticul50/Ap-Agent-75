/**
 * AP AGENT — AP NATIVE BUILD ENGINE SPECIFICATION (APS-NATIVE-BUILD-021)
 *
 * Implements the TypeScript architecture specification, repository discovery reconciliation
 * (comparing existing `apps/android` wrapper vs `021` target configuration), GitHub Actions
 * free-tier cost estimator, and artifact verification checklist for AP Native Build.
 *
 * Honesty & Environment Note:
 * - Google AI Studio runs in a Node.js/Linux container without Android SDK, Android NDK,
 *   Gradle daemon, or `sherpa-onnx.aar`. Therefore APK compilation and `apksigner` checks
 *   must execute on GitHub Actions (`android-apk.yml` / `ap-native-build.yml`) or Android Studio.
 * - Never fabricates APK hashes, AAR binaries, or Android build outputs.
 */

export interface APAndroidBuildToolchainSpec {
  nativeLanguage: "Kotlin";
  javaVersion: "17";
  compileSdk: number;
  targetSdk: number;
  minSdk: number;
  agpVersion: string;
  gradleVersion: string;
  kotlinVersion: string;
  ndkVersion: string;
  cmakeVersion: string;
  abiFilters: readonly string[];
  namespace: string;
  applicationId: string;
}

export interface APBuildReconciliationEntry {
  component: string;
  existingAppsAndroid: string;
  target021Spec: string;
  status: "ALIGNED" | "COEXISTS" | "RECONCILE_BEFORE_RELEASE";
  notes: string;
}

export interface APGitHubActionsCostEstimate {
  dailyBuilds: number;
  minutesPerBuild: number;
  days: number;
  monthlyQuotaMinutes: number;
  totalMonthlyBuilds: number;
  consumedMinutes: number;
  overQuotaMinutes: number;
  withinFreeQuota: boolean;
  caveat: string;
}

export const EXISTING_APPS_ANDROID_CONFIG: APAndroidBuildToolchainSpec = {
  nativeLanguage: "Kotlin",
  javaVersion: "17",
  compileSdk: 36,
  targetSdk: 35,
  minSdk: 29,
  agpVersion: "8.7.3",
  gradleVersion: "8.11.1",
  kotlinVersion: "2.4.0",
  ndkVersion: "not-pinned",
  cmakeVersion: "not-pinned",
  abiFilters: ["arm64-v8a"],
  namespace: "ro.accesspower.agent",
  applicationId: "ro.accesspower.agent",
};

export const TARGET_021_NATIVE_BUILD_SPEC: APAndroidBuildToolchainSpec = {
  nativeLanguage: "Kotlin",
  javaVersion: "17",
  compileSdk: 36,
  targetSdk: 36,
  minSdk: 26,
  agpVersion: "8.10.1",
  gradleVersion: "8.11.1",
  kotlinVersion: "2.1.21",
  ndkVersion: "28.2.13676358",
  cmakeVersion: "3.22.1",
  abiFilters: ["arm64-v8a"],
  namespace: "com.accesspower.aura",
  applicationId: "com.accesspower.aura",
};

export const AP_NATIVE_BUILD_RECONCILIATION: readonly APBuildReconciliationEntry[] = [
  {
    component: "Android Compile SDK & JDK",
    existingAppsAndroid: "compileSdk 36 · Java 17",
    target021Spec: "compileSdk 36 · Java 17",
    status: "ALIGNED",
    notes: "Compatibile fără modificări.",
  },
  {
    component: "Target ABI",
    existingAppsAndroid: "arm64-v8a",
    target021Spec: "arm64-v8a",
    status: "ALIGNED",
    notes: "APK optimizat exclusiv ARM64 (16 KB ELF alignment de verificat la AAR).",
  },
  {
    component: "Gradle Version",
    existingAppsAndroid: "8.11.1 (setup-gradle@v4)",
    target021Spec: "8.11.1",
    status: "ALIGNED",
    notes: "Lipsesc fișierele Gradle Wrapper locale (`gradlew`) în repo; CI folosește `setup-gradle@v4`.",
  },
  {
    component: "AGP & Kotlin Plugin",
    existingAppsAndroid: "AGP 8.7.3 · Kotlin 2.4.0 (Android Studio/CI)",
    target021Spec: "AGP 8.10.1 · Kotlin 2.1.21 + serialization",
    status: "RECONCILE_BEFORE_RELEASE",
    notes: "Kotlin plugin trebuie aliniat cu `kotlinx-serialization` înainte de activarea modulelor 001–018.",
  },
  {
    component: "Application ID / Namespace",
    existingAppsAndroid: "ro.accesspower.agent (minSdk 29)",
    target021Spec: "com.accesspower.aura (minSdk 26)",
    status: "COEXISTS",
    notes: "Păstrăm `ro.accesspower.agent` intact pentru a nu rupe semnătura și actualizările APK existente.",
  },
  {
    component: "Native Neural Library",
    existingAppsAndroid: "litertlm-android:0.18.0",
    target021Spec: "libs/sherpa-onnx.aar + SHA256SUMS + ap_aura_native JNI",
    status: "RECONCILE_BEFORE_RELEASE",
    notes: "Fișierul binar `sherpa-onnx.aar` și `SHA256SUMS` nu sunt incluse; trebuie descărcate/verificate din sursă oficială.",
  },
];

export const AP_NATIVE_BUILD_ARTIFACTS = {
  proguardRules: "apps/android/app/proguard-rules.pro",
  cmakeLists: "apps/android/app/src/main/cpp/CMakeLists.txt",
  cppBridge: "apps/android/app/src/main/cpp/ap_native_bridge.cpp",
  diagnosticsKotlin: "apps/android/app/src/main/java/com/accesspower/aura/voice/APNativeDiagnostics.kt",
  existingApkWorkflow: ".github/workflows/android-apk.yml",
  auraNativeWorkflow: ".github/workflows/ap-native-build.yml",
} as const;

export function estimateGitHubActionsCost(params: {
  dailyBuilds: number;
  minutesPerBuild: number;
  monthlyQuotaMinutes: number;
  days?: number;
}): APGitHubActionsCostEstimate {
  const days = params.days ?? 30;
  const dailyBuilds = Math.max(0, params.dailyBuilds);
  const minutesPerBuild = Math.max(0, params.minutesPerBuild);
  const monthlyQuotaMinutes = Math.max(0, params.monthlyQuotaMinutes);

  const totalMonthlyBuilds = dailyBuilds * days;
  const consumedMinutes = Math.round(totalMonthlyBuilds * minutesPerBuild);
  const overQuotaMinutes = Math.max(0, consumedMinutes - monthlyQuotaMinutes);

  return {
    dailyBuilds,
    minutesPerBuild,
    days,
    monthlyQuotaMinutes,
    totalMonthlyBuilds,
    consumedMinutes,
    overQuotaMinutes,
    withinFreeQuota: overQuotaMinutes === 0,
    caveat:
      "Estimator orientativ. Cotele reale ale contului GitHub, tarifele și durata exactă a build-ului se verifică în GitHub Billing.",
  };
}

export const NATIVE_BUILD_SPEC = {
  moduleId: "021",
  name: "AP Native Build",
  architecture: "arm64-v8a",
  ciProvider: "GitHub Actions",
  existingWorkflow: AP_NATIVE_BUILD_ARTIFACTS.existingApkWorkflow,
  nativeWorkflow: AP_NATIVE_BUILD_ARTIFACTS.auraNativeWorkflow,
  requiresSherpaAarAndSha256: true,
  canCompileAndroidInWebContainer: false,
  apiCostEUR: 0.0,
} as const;

export function getNativeBuildSummary(): string {
  return `Modulul 021 (${NATIVE_BUILD_SPEC.name}) pregătește infrastructura CI/CD ARM64 (Gradle/SDK 36/NDK/CMake/JNI/ProGuard/SHA-256) pentru compilare pe GitHub Actions fără PC, reconciliind wrapper-ul existent \`apps/android\` și semnalând explicit lipsa binarelor \`sherpa-onnx.aar\` + \`SHA256SUMS\`.`;
}
