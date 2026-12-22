package com.accesspower.aura.testing

import android.os.PowerManager
import android.os.SystemClock
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

enum class APDevicePerformanceMode {
    PERFORMANCE,
    BALANCED,
    EFFICIENT,
    LOW_RESOURCE,
    PROTECTED
}

/**
 * Contract de control adaptiv al runtime-ului neuronal.
 * Nu activează automat servicii cloud plătite și nu eliberează modele aflate în execuție activă.
 */
interface APAdaptiveRuntimeControl {
    suspend fun setInferenceThreads(threads: Int)
    suspend fun isAnyModelInActiveUse(): Boolean
    suspend fun suspendOptionalModels()
    suspend fun releaseUnusedModels()
    suspend fun reduceBackgroundProcessing()
    suspend fun pauseHeavyInference()
    suspend fun notifyResourceWarning(message: String)
}

/**
 * Modul 026 (ADT-20, ADT-21, ADT-28):
 * Protecție adaptivă cu histerezis, interval de stabilizare și ieșire controlată din modul PROTECTED.
 */
class APAdaptiveDeviceProtection(
    private val runtime: APAdaptiveRuntimeControl,
    private val stabilizationWindowMs: Long = 15000L,
    private val protectedRecoveryMinAvailableRamMB: Long = 900L,
    private val maxSafeTemperatureC: Float = 39.5f
) {
    private val mutex = Mutex()
    private var currentMode = APDevicePerformanceMode.BALANCED
    private var lastTransitionElapsedMs = 0L

    init {
        require(stabilizationWindowMs >= 1000L) {
            "stabilizationWindowMs trebuie sa fie cel putin 1000 ms"
        }
        require(protectedRecoveryMinAvailableRamMB > 0L)
    }

    suspend fun currentMode(): APDevicePerformanceMode = mutex.withLock { currentMode }

    suspend fun evaluate(
        metrics: APRuntimeMetrics,
        preferPerformanceWhenPlugged: Boolean = false
    ): APDevicePerformanceMode = mutex.withLock {
        // Revenirea din modul PROTECTED nu se face automat la prima probă NORMAL:
        // necesită apel explicit de recuperare controlată (`recoverFromProtected`).
        if (currentMode == APDevicePerformanceMode.PROTECTED) {
            return@withLock APDevicePerformanceMode.PROTECTED
        }

        val target = when (metrics.pressure) {
            APResourcePressure.NORMAL ->
                if (preferPerformanceWhenPlugged &&
                    metrics.device.charging == true &&
                    metrics.device.availableRamMB >= protectedRecoveryMinAvailableRamMB * 2
                ) {
                    APDevicePerformanceMode.PERFORMANCE
                } else {
                    APDevicePerformanceMode.BALANCED
                }
            APResourcePressure.WARNING -> APDevicePerformanceMode.EFFICIENT
            APResourcePressure.HIGH -> APDevicePerformanceMode.LOW_RESOURCE
            APResourcePressure.CRITICAL -> APDevicePerformanceMode.PROTECTED
        }

        if (target == currentMode) {
            return@withLock currentMode
        }

        val nowElapsed = SystemClock.elapsedRealtime()
        val isEscalatingProtection = target.ordinal > currentMode.ordinal
        val withinCooldown =
            lastTransitionElapsedMs > 0L && (nowElapsed - lastTransitionElapsedMs) < stabilizationWindowMs

        // Escaladarea către protecție (CRITICAL / HIGH) se aplică imediat; relaxarea așteaptă fereastra de stabilizare.
        if (!isEscalatingProtection && withinCooldown) {
            return@withLock currentMode
        }

        applyModeLocked(target)
        lastTransitionElapsedMs = nowElapsed
        currentMode = target
        currentMode
    }

    /**
     * Revenire controlată din modul PROTECTED numai după verificarea temperaturii,
     * statusului termic și memoriei RAM disponibile.
     */
    suspend fun recoverFromProtected(snapshot: APDeviceSnapshot): Boolean = mutex.withLock {
        if (currentMode != APDevicePerformanceMode.PROTECTED) return@withLock true

        val thermal = snapshot.thermalStatus ?: 0
        val tempC = snapshot.batteryTemperatureC
        val safeThermals =
            thermal < PowerManager.THERMAL_STATUS_MODERATE &&
                (tempC == null || tempC <= maxSafeTemperatureC)
        val safeMemory =
            !snapshot.lowMemory && snapshot.availableRamMB >= protectedRecoveryMinAvailableRamMB

        if (!safeThermals || !safeMemory) {
            return@withLock false
        }

        applyModeLocked(APDevicePerformanceMode.EFFICIENT)
        lastTransitionElapsedMs = SystemClock.elapsedRealtime()
        currentMode = APDevicePerformanceMode.EFFICIENT
        true
    }

    private suspend fun applyModeLocked(target: APDevicePerformanceMode) {
        val activeInference = runtime.isAnyModelInActiveUse()
        when (target) {
            APDevicePerformanceMode.PERFORMANCE -> {
                runtime.setInferenceThreads(4)
            }
            APDevicePerformanceMode.BALANCED -> {
                runtime.setInferenceThreads(2)
            }
            APDevicePerformanceMode.EFFICIENT -> {
                runtime.setInferenceThreads(1)
                runtime.reduceBackgroundProcessing()
            }
            APDevicePerformanceMode.LOW_RESOURCE -> {
                runtime.setInferenceThreads(1)
                runtime.suspendOptionalModels()
                if (!activeInference) {
                    runtime.releaseUnusedModels()
                }
                runtime.reduceBackgroundProcessing()
            }
            APDevicePerformanceMode.PROTECTED -> {
                runtime.pauseHeavyInference()
                runtime.suspendOptionalModels()
                if (!activeInference) {
                    runtime.releaseUnusedModels()
                }
                runtime.notifyResourceWarning(
                    "Resursele dispozitivului sunt limitate. Procesarea intensivă a fost suspendată."
                )
            }
        }
    }
}
