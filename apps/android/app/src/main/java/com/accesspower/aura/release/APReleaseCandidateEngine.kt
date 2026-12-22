package com.accesspower.aura.release

enum class APReleaseGateStatus {
    NOT_EXECUTED,
    PASSED,
    FAILED,
    BLOCKED
}

data class APReleaseGateReportEntry(
    val gateId: String,
    val title: String,
    val status: APReleaseGateStatus,
    val codeRevision: String,
    val artifactSha256: String,
    val evidenceReference: String?,
    val notes: String
)

data class APReleaseCandidateSafetyCheck(
    val compileErrors: Int,
    val nativeErrors: Int,
    val criticalVulnerabilities: Int,
    val unauthorizedSpendCents: Long,
    val privacyViolations: Int,
    val accessibilityRegressions: Int,
    val unverifiedModelsCount: Int
)

data class APReleaseCandidateDecision(
    val version: String,
    val codeRevision: String,
    val artifactSha256: String,
    val releaseAuthorized: Boolean,
    val autoPublishAuthorized: Boolean,
    val passedGatesCount: Int,
    val totalGatesCount: Int,
    val blockingReasons: List<String>
)

/**
 * Modul 027 (§16 Release Candidate Governance):
 * Verifică toate cele 18 Release Gates (RCG-01..RCG-18), corelează rapoartele cu aceeași
 * revizie de cod și același hash SHA-256 al artefactului și blochează fail-closed lansarea.
 */
object APReleaseCandidateEngine {
    const val RELEASE_CANDIDATE_VERSION = "1.0.0-RC1"

    val REQUIRED_18_GATES: List<Pair<String, String>> = listOf(
        "RCG-01" to "Complete Project Inventory (001–027)",
        "RCG-02" to "Unified Composition Root & Single Ownership",
        "RCG-03" to "Complete Voice Integration & Compatibility",
        "RCG-04" to "Cognitive Core Integration",
        "RCG-05" to "Local-First Governance",
        "RCG-06" to "Universal Model Registry & Active Leases",
        "RCG-07" to "AP Cost Guard Financial Validation (0 EUR default)",
        "RCG-08" to "AccessPower Standard Accessibility Validation",
        "RCG-09" to "AP Clean Room Consolidation",
        "RCG-10" to "AP Red Team Adversarial Hardening",
        "RCG-11" to "AP Runtime Optimization",
        "RCG-12" to "AP Romanian Voice Benchmark",
        "RCG-13" to "Android Native Build & ARM64 16KB Alignment",
        "RCG-14" to "Automated CI/CD & SBOM Verification",
        "RCG-15" to "Real Device Testing (Samsung Galaxy S26 FE / A34)",
        "RCG-16" to "Privacy & Zero Embedded API Keys Verification",
        "RCG-17" to "APK Integrity, Signature & SHA-256 Verification",
        "RCG-18" to "Final Human Sign-Off & Manual Release Approval"
    )

    fun evaluate(
        expectedRevision: String,
        expectedArtifactSha256: String,
        entries: List<APReleaseGateReportEntry>,
        safety: APReleaseCandidateSafetyCheck
    ): APReleaseCandidateDecision {
        val blockers = mutableListOf<String>()

        if (expectedRevision.isBlank()) blockers += "Revizia de cod lipsește."
        if (expectedArtifactSha256.length < 64) blockers += "Hash-ul SHA-256 al artefactului este invalid sau absent."

        if (safety.compileErrors > 0) blockers += "Erori de compilare detectate (${safety.compileErrors})."
        if (safety.nativeErrors > 0) blockers += "Erori native/JNI detectate (${safety.nativeErrors})."
        if (safety.criticalVulnerabilities > 0) blockers += "Vulnerabilități critice (${safety.criticalVulnerabilities})."
        if (safety.unauthorizedSpendCents > 0L) blockers += "Costuri neautorizate (${safety.unauthorizedSpendCents} cenți)."
        if (safety.privacyViolations > 0) blockers += "Probleme de confidențialitate (${safety.privacyViolations})."
        if (safety.accessibilityRegressions > 0) blockers += "Regresii de accesibilitate (${safety.accessibilityRegressions})."
        if (safety.unverifiedModelsCount > 0) blockers += "Modele neverificate detectate (${safety.unverifiedModelsCount})."

        val byId = entries.associateBy { it.gateId }
        var passedCount = 0

        for ((gateId, title) in REQUIRED_18_GATES) {
            val entry = byId[gateId]
            if (entry == null) {
                blockers += "$gateId ($title): lipsă raport de validare."
                continue
            }
            if (entry.codeRevision != expectedRevision) {
                blockers += "$gateId ($title): revizie necorelată (${entry.codeRevision} != $expectedRevision)."
                continue
            }
            if (entry.artifactSha256 != expectedArtifactSha256) {
                blockers += "$gateId ($title): artefact SHA-256 necorelat."
                continue
            }
            if (entry.evidenceReference.isNullOrBlank()) {
                blockers += "$gateId ($title): dovezi insuficiente (evidenceReference lipsă)."
                continue
            }
            if (entry.status != APReleaseGateStatus.PASSED) {
                blockers += "$gateId ($title): status ${entry.status}."
                continue
            }
            passedCount += 1
        }

        return APReleaseCandidateDecision(
            version = RELEASE_CANDIDATE_VERSION,
            codeRevision = expectedRevision,
            artifactSha256 = expectedArtifactSha256,
            releaseAuthorized = blockers.isEmpty(),
            autoPublishAuthorized = false,
            passedGatesCount = passedCount,
            totalGatesCount = REQUIRED_18_GATES.size,
            blockingReasons = blockers
        )
    }
}
