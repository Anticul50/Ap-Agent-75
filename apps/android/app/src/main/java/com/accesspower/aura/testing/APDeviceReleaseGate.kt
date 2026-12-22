package com.accesspower.aura.testing

enum class APTestExecutionEnvironment {
    SIMULATED,
    EMULATOR,
    PHYSICAL_DEVICE
}

enum class APDeviceValidationStatus {
    NOT_EXECUTED,
    PASSED,
    FAILED,
    BLOCKED
}

data class APComponentValidationRecord(
    val id: String,
    val title: String,
    val environment: APTestExecutionEnvironment,
    val status: APDeviceValidationStatus,
    val measuredDeviceModel: String?,
    val notes: String,
    val evidenceHashSha256: String?
)

data class APReleaseGateSafetySignals(
    val nativeCrashesDetected: Int,
    val jniErrorsDetected: Int,
    val significantMemoryLeaksDetected: Int,
    val uncontrolledOverheatingEvents: Int,
    val unauthorizedMicActivations: Int,
    val unauthorizedCloudSpendCents: Long,
    val accessibilityRegressions: Int,
    val incompatibleModelsDetected: Int,
    val dataLossEvents: Int
)

data class APDeviceReleaseDecision(
    val releaseAuthorized: Boolean,
    val blockingReasons: List<String>,
    val simulatedCount: Int,
    val emulatorCount: Int,
    val physicalDevicePassedCount: Int,
    val totalComponents: Int
)

/**
 * Modul 026 (ADT-30):
 * Poarta finală pentru testarea pe dispozitiv real Android.
 * Separă strict testele simulate, testele pe emulator și testele pe dispozitiv fizic.
 * Blochează release-ul dacă lipsește oricare verificare obligatorie pe dispozitiv fizic sau apare un risc critic.
 */
object APDeviceReleaseGate {
    val REQUIRED_COMPONENT_IDS: List<String> = (1..30).map { index ->
        "ADT-${index.toString().padStart(2, '0')}"
    }

    fun evaluate(
        records: List<APComponentValidationRecord>,
        signals: APReleaseGateSafetySignals
    ): APDeviceReleaseDecision {
        val blockers = mutableListOf<String>()

        if (signals.nativeCrashesDetected > 0) blockers += "Crash-uri native detectate (${signals.nativeCrashesDetected})"
        if (signals.jniErrorsDetected > 0) blockers += "Erori JNI detectate (${signals.jniErrorsDetected})"
        if (signals.significantMemoryLeaksDetected > 0) blockers += "Pierderi semnificative de memorie (${signals.significantMemoryLeaksDetected})"
        if (signals.uncontrolledOverheatingEvents > 0) blockers += "Supraîncălzire necontrolată (${signals.uncontrolledOverheatingEvents})"
        if (signals.unauthorizedMicActivations > 0) blockers += "Microfon activ fără autorizare (${signals.unauthorizedMicActivations})"
        if (signals.unauthorizedCloudSpendCents > 0L) blockers += "Costuri neautorizate (${signals.unauthorizedCloudSpendCents} cenți)"
        if (signals.accessibilityRegressions > 0) blockers += "Regresii de accesibilitate (${signals.accessibilityRegressions})"
        if (signals.incompatibleModelsDetected > 0) blockers += "Modele incompatibile (${signals.incompatibleModelsDetected})"
        if (signals.dataLossEvents > 0) blockers += "Pierderi de date detectate (${signals.dataLossEvents})"

        val byId = records.groupBy { it.id }
        var physicalPassed = 0
        for (reqId in REQUIRED_COMPONENT_IDS) {
            val entries = byId[reqId].orEmpty()
            val hasPhysicalPass = entries.any {
                it.environment == APTestExecutionEnvironment.PHYSICAL_DEVICE &&
                    it.status == APDeviceValidationStatus.PASSED &&
                    !it.measuredDeviceModel.isNullOrBlank() &&
                    !it.evidenceHashSha256.isNullOrBlank()
            }
            if (hasPhysicalPass) {
                physicalPassed += 1
            } else {
                blockers += "Testul obligatoriu $reqId nu are dovadă PASS pe dispozitiv fizic."
            }
        }

        return APDeviceReleaseDecision(
            releaseAuthorized = blockers.isEmpty(),
            blockingReasons = blockers,
            simulatedCount = records.count { it.environment == APTestExecutionEnvironment.SIMULATED },
            emulatorCount = records.count { it.environment == APTestExecutionEnvironment.EMULATOR },
            physicalDevicePassedCount = physicalPassed,
            totalComponents = REQUIRED_COMPONENT_IDS.size
        )
    }
}
