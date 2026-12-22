package com.accesspower.aura.accessibility

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

enum class APValidationDomain {
    UNIVERSAL_ACCESS,
    USER_AUTONOMY,
    VOICE_INTERACTION,
    ROMANIAN_LANGUAGE,
    MOTOR_ACCESSIBILITY,
    ONE_HAND_INTERACTION,
    HANDS_FREE_INTERACTION,
    VISUAL_ACCESSIBILITY,
    AUDITORY_ACCESSIBILITY,
    COGNITIVE_ACCESSIBILITY,
    SCREEN_READER,
    SWITCH_ACCESS,
    KEYBOARD_NAVIGATION,
    TOUCH_TARGETS,
    CONTRAST,
    TEXT_SCALING,
    MULTIMODAL_FEEDBACK,
    AUTHENTICATION,
    FINANCIAL_CONTROL,
    AGENT_GOVERNANCE,
    ERROR_RECOVERY
}

enum class APValidationOutcome {
    PASS,
    FAIL,
    NOT_TESTED,
    NOT_APPLICABLE,
    INSUFFICIENT_EVIDENCE,
    ERROR
}

enum class APValidationSeverity {
    INFORMATIONAL,
    MINOR,
    MAJOR,
    CRITICAL
}

enum class APEvaluationMethod {
    AUTOMATED,
    MANUAL,
    ASSISTIVE_TECHNOLOGY,
    USER_TESTING,
    HYBRID
}

enum class APAccessibilityGateState {
    IDLE,
    VALIDATING,
    BLOCKED,
    REVIEW_REQUIRED,
    ERROR
}

data class APNormativeRequirement(
    val id: String,
    val standardVersion: String,
    val sourceReference: String,
    val domain: APValidationDomain,
    val description: String,
    val mandatory: Boolean,
    val severity: APValidationSeverity,
    val requiredMethods: Set<APEvaluationMethod>
)

data class APAccessibilityEvidence(
    val id: String,
    val requirementId: String,
    val revision: String,
    val method: APEvaluationMethod,
    val artifactReference: String,
    val artifactSha256: String,
    val evaluatorId: String,
    val timestampMs: Long
)

data class APRequirementEvaluation(
    val requirementId: String,
    val outcome: APValidationOutcome,
    val componentId: String,
    val description: String,
    val evidence: List<APAccessibilityEvidence>,
    val applicabilityJustification: String? = null
)

data class APAccessibilityValidationContext(
    val revision: String,
    val standardVersion: String,
    val platform: String,
    val profileId: String,
    val deviceId: String
)

interface APNormativeRequirementRegistry {
    suspend fun getRequirements(
        standardVersion: String,
        profileId: String
    ): List<APNormativeRequirement>

    suspend fun verifyIntegrity(): Boolean
}

interface APAccessibilityEvidenceVerifier {
    suspend fun verify(
        evidence: APAccessibilityEvidence,
        context: APAccessibilityValidationContext
    ): Boolean
}

interface APApplicabilityVerifier {
    suspend fun verify(
        requirement: APNormativeRequirement,
        evaluation: APRequirementEvaluation,
        context: APAccessibilityValidationContext
    ): Boolean
}

data class APAccessibilityValidationReport(
    val revision: String,
    val standardVersion: String,
    val totalRequirements: Int,
    val passed: Int,
    val failed: Int,
    val notTested: Int,
    val notApplicable: Int,
    val insufficientEvidence: Int,
    val criticalFailures: Int,
    val majorFailures: Int,
    val blockingRequirements: List<String>,
    val evaluations: List<APRequirementEvaluation>,
    val accessibilityGatePassed: Boolean,
    val conformityClaimAuthorized: Boolean = false,
    val releaseAuthorized: Boolean = false
)

class APAccessibilityValidationEngine(
    private val registry: APNormativeRequirementRegistry,
    private val evidenceVerifier: APAccessibilityEvidenceVerifier,
    private val applicabilityVerifier: APApplicabilityVerifier
) {
    private val mutex = Mutex()
    private val _state = MutableStateFlow(APAccessibilityGateState.IDLE)
    val state = _state.asStateFlow()

    private val _report = MutableStateFlow<APAccessibilityValidationReport?>(null)
    val report = _report.asStateFlow()

    suspend fun validate(
        context: APAccessibilityValidationContext,
        evaluations: List<APRequirementEvaluation>
    ): Result<APAccessibilityValidationReport> =
        mutex.withLock {
            try {
                _report.value = null
                _state.value = APAccessibilityGateState.VALIDATING

                check(registry.verifyIntegrity()) {
                    "Registrul normativ nu este verificat"
                }

                val requirements = registry.getRequirements(
                    context.standardVersion,
                    context.profileId
                )
                check(requirements.isNotEmpty())
                check(requirements.all { it.standardVersion == context.standardVersion })
                check(requirements.map { it.id }.distinct().size == requirements.size)
                check(evaluations.map { it.requirementId }.distinct().size == evaluations.size)

                val indexed = evaluations.associateBy { it.requirementId }
                val verified = mutableListOf<APRequirementEvaluation>()
                val blocking = mutableListOf<String>()
                var criticalFailures = 0
                var majorFailures = 0

                for (requirement in requirements) {
                    val evaluation =
                        indexed[requirement.id]
                            ?: APRequirementEvaluation(
                                requirementId = requirement.id,
                                outcome = APValidationOutcome.NOT_TESTED,
                                componentId = "UNVERIFIED",
                                description = "Evaluare absentă",
                                evidence = emptyList()
                            )

                    val result = verifyEvaluation(requirement, evaluation, context)
                    verified.add(result)

                    if (result.outcome == APValidationOutcome.FAIL) {
                        when (requirement.severity) {
                            APValidationSeverity.CRITICAL -> criticalFailures++
                            APValidationSeverity.MAJOR -> majorFailures++
                            else -> Unit
                        }
                    }

                    val accepted =
                        result.outcome == APValidationOutcome.PASS ||
                            result.outcome == APValidationOutcome.NOT_APPLICABLE

                    val severityBlocks =
                        requirement.severity in setOf(
                            APValidationSeverity.CRITICAL,
                            APValidationSeverity.MAJOR
                        )

                    if (!accepted && (requirement.mandatory || severityBlocks)) {
                        blocking.add(requirement.id)
                    }
                }

                val gatePassed = blocking.isEmpty()
                val finalReport = APAccessibilityValidationReport(
                    revision = context.revision,
                    standardVersion = context.standardVersion,
                    totalRequirements = requirements.size,
                    passed = verified.count { it.outcome == APValidationOutcome.PASS },
                    failed = verified.count { it.outcome == APValidationOutcome.FAIL },
                    notTested = verified.count { it.outcome == APValidationOutcome.NOT_TESTED },
                    notApplicable = verified.count { it.outcome == APValidationOutcome.NOT_APPLICABLE },
                    insufficientEvidence = verified.count {
                        it.outcome in setOf(
                            APValidationOutcome.INSUFFICIENT_EVIDENCE,
                            APValidationOutcome.ERROR
                        )
                    },
                    criticalFailures = criticalFailures,
                    majorFailures = majorFailures,
                    blockingRequirements = blocking.toList(),
                    evaluations = verified.toList(),
                    accessibilityGatePassed = gatePassed,
                    conformityClaimAuthorized = false,
                    releaseAuthorized = false
                )

                _report.value = finalReport
                _state.value =
                    if (gatePassed) {
                        APAccessibilityGateState.REVIEW_REQUIRED
                    } else {
                        APAccessibilityGateState.BLOCKED
                    }

                Result.success(finalReport)
            } catch (e: CancellationException) {
                _state.value = APAccessibilityGateState.IDLE
                throw e
            } catch (e: Exception) {
                _state.value = APAccessibilityGateState.ERROR
                Result.failure(e)
            }
        }

    private suspend fun verifyEvaluation(
        requirement: APNormativeRequirement,
        evaluation: APRequirementEvaluation,
        context: APAccessibilityValidationContext
    ): APRequirementEvaluation {
        if (evaluation.outcome == APValidationOutcome.NOT_APPLICABLE) {
            val valid =
                !evaluation.applicabilityJustification.isNullOrBlank() &&
                    applicabilityVerifier.verify(requirement, evaluation, context)

            return if (valid) {
                evaluation
            } else {
                evaluation.copy(outcome = APValidationOutcome.INSUFFICIENT_EVIDENCE)
            }
        }

        if (evaluation.outcome != APValidationOutcome.PASS) {
            return evaluation
        }

        val validEvidence = mutableListOf<APAccessibilityEvidence>()
        for (evidence in evaluation.evidence) {
            if (
                evidence.requirementId == requirement.id &&
                evidence.revision == context.revision &&
                evidenceVerifier.verify(evidence, context)
            ) {
                validEvidence.add(evidence)
            }
        }

        val methods = validEvidence.map { it.method }.toSet()
        val sufficient = validEvidence.isNotEmpty() && methods.containsAll(requirement.requiredMethods)

        return if (sufficient) {
            evaluation.copy(evidence = validEvidence)
        } else {
            evaluation.copy(
                outcome = APValidationOutcome.INSUFFICIENT_EVIDENCE,
                evidence = validEvidence
            )
        }
    }
}
