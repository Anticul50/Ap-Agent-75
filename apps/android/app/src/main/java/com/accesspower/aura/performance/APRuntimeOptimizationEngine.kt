package com.accesspower.aura.performance

import android.app.ActivityManager
import android.content.Context
import android.os.BatteryManager
import android.os.Build
import android.os.Debug
import android.os.PowerManager
import android.os.SystemClock
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

enum class APPerformanceProfile {
    ULTRA_LOW_POWER,
    ENERGY_SAVER,
    BALANCED,
    PERFORMANCE,
    THERMAL_PROTECTION,
    MEMORY_PROTECTION
}

enum class APResourcePressure {
    NORMAL,
    MODERATE,
    HIGH,
    CRITICAL
}

enum class APComputeBackend {
    CPU,
    GPU,
    NPU,
    CLOUD
}

data class APRuntimeOptimizationConfig(
    val monitoringIntervalMs: Long = 10000,
    val minimumAvailableRamMB: Long = 512,
    val preferredAvailableRamMB: Long = 1024,
    val lowBatteryThreshold: Int = 20,
    val criticalBatteryThreshold: Int = 10,
    val maximumInferenceThreads: Int = 4,
    val minimumInferenceThreads: Int = 1,
    val enableAdaptiveOptimization: Boolean = true,
    val enableAutomaticCloudSwitch: Boolean = false,
    val profileCooldownMs: Long = 30000
)

data class APDeviceResourceSnapshot(
    val timestampMs: Long,
    val totalRamMB: Long,
    val availableRamMB: Long,
    val processRamMB: Long,
    val lowMemory: Boolean,
    val cpuCores: Int,
    val batteryPercentage: Int?,
    val charging: Boolean,
    val powerSaveMode: Boolean,
    val thermalStatus: Int?,
    val supportedABIs: List<String>
)

data class APOptimizationDecision(
    val profile: APPerformanceProfile,
    val memoryPressure: APResourcePressure,
    val inferenceThreads: Int,
    val allowAdvancedLocalModels: Boolean,
    val allowBackgroundInference: Boolean,
    val releaseIdleModels: Boolean,
    val reduceAudioProcessing: Boolean,
    val cloudFallbackSuggested: Boolean,
    val reason: String
)

interface APRuntimeOptimizationTarget {
    suspend fun applyInferenceThreads(threads: Int)
    suspend fun setAdvancedModelsEnabled(enabled: Boolean)
    suspend fun setBackgroundInferenceEnabled(enabled: Boolean)
    suspend fun releaseIdleModels()
    suspend fun setReducedAudioProcessing(enabled: Boolean)
}

class APRuntimeOptimizationEngine(
    context: Context,
    private val target: APRuntimeOptimizationTarget,
    private val config: APRuntimeOptimizationConfig = APRuntimeOptimizationConfig()
) {
    private val appContext = context.applicationContext
    private val activityManager =
        appContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    private val batteryManager =
        appContext.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
    private val powerManager =
        appContext.getSystemService(Context.POWER_SERVICE) as PowerManager

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val mutex = Mutex()

    private val _resources = MutableStateFlow<APDeviceResourceSnapshot?>(null)
    val resources = _resources.asStateFlow()

    private val _decision = MutableStateFlow<APOptimizationDecision?>(null)
    val decision = _decision.asStateFlow()

    private val _errors = MutableSharedFlow<String>(extraBufferCapacity = 16)
    val errors = _errors.asSharedFlow()

    private var monitoringJob: Job? = null
    private var lastApplied: APOptimizationDecision? = null
    private var lastProfileChangeMs = 0L
    private var released = false

    init {
        require(config.monitoringIntervalMs >= 1000)
        require(config.minimumInferenceThreads > 0)
        require(config.maximumInferenceThreads >= config.minimumInferenceThreads)
        require(config.minimumAvailableRamMB > 0)
        require(config.preferredAvailableRamMB >= config.minimumAvailableRamMB)
        require(config.criticalBatteryThreshold in 0..100)
        require(config.lowBatteryThreshold in config.criticalBatteryThreshold..100)
        require(!config.enableAutomaticCloudSwitch)
    }

    fun captureResources(): APDeviceResourceSnapshot {
        val memory = ActivityManager.MemoryInfo()
        activityManager.getMemoryInfo(memory)

        val processMemory = Debug.MemoryInfo()
        Debug.getMemoryInfo(processMemory)

        val battery = batteryManager.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        val charging = batteryManager.isCharging
        val thermalStatus =
            if (Build.VERSION.SDK_INT >= 29) {
                powerManager.currentThermalStatus
            } else {
                null
            }

        return APDeviceResourceSnapshot(
            timestampMs = System.currentTimeMillis(),
            totalRamMB = memory.totalMem / 1048576,
            availableRamMB = memory.availMem / 1048576,
            processRamMB = processMemory.totalPss.toLong() / 1024,
            lowMemory = memory.lowMemory,
            cpuCores = Runtime.getRuntime().availableProcessors(),
            batteryPercentage = battery.takeIf { it in 0..100 },
            charging = charging,
            powerSaveMode = powerManager.isPowerSaveMode,
            thermalStatus = thermalStatus,
            supportedABIs = Build.SUPPORTED_ABIS.toList()
        )
    }

    fun evaluate(resources: APDeviceResourceSnapshot): APOptimizationDecision {
        val memoryPressure =
            when {
                resources.lowMemory -> APResourcePressure.CRITICAL
                resources.availableRamMB < config.minimumAvailableRamMB -> APResourcePressure.HIGH
                resources.availableRamMB < config.preferredAvailableRamMB -> APResourcePressure.MODERATE
                else -> APResourcePressure.NORMAL
            }

        val severeThermal =
            (resources.thermalStatus ?: 0) >= PowerManager.THERMAL_STATUS_SEVERE

        val criticalBattery =
            !resources.charging &&
                resources.batteryPercentage?.let { it <= config.criticalBatteryThreshold } == true

        val lowBattery =
            !resources.charging &&
                resources.batteryPercentage?.let { it <= config.lowBatteryThreshold } == true

        val profile =
            when {
                severeThermal -> APPerformanceProfile.THERMAL_PROTECTION
                memoryPressure in setOf(APResourcePressure.CRITICAL, APResourcePressure.HIGH) ->
                    APPerformanceProfile.MEMORY_PROTECTION
                criticalBattery -> APPerformanceProfile.ULTRA_LOW_POWER
                lowBattery || resources.powerSaveMode -> APPerformanceProfile.ENERGY_SAVER
                resources.charging &&
                    resources.thermalStatus == PowerManager.THERMAL_STATUS_NONE &&
                    memoryPressure == APResourcePressure.NORMAL ->
                    APPerformanceProfile.PERFORMANCE
                else -> APPerformanceProfile.BALANCED
            }

        val threads =
            when (profile) {
                APPerformanceProfile.ULTRA_LOW_POWER -> 1
                APPerformanceProfile.THERMAL_PROTECTION -> 1
                APPerformanceProfile.MEMORY_PROTECTION -> 1
                APPerformanceProfile.ENERGY_SAVER -> 2
                APPerformanceProfile.BALANCED -> 2
                APPerformanceProfile.PERFORMANCE -> 4
            }.coerceIn(
                config.minimumInferenceThreads,
                minOf(config.maximumInferenceThreads, resources.cpuCores.coerceAtLeast(1))
            )

        val constrained =
            profile in setOf(
                APPerformanceProfile.ULTRA_LOW_POWER,
                APPerformanceProfile.THERMAL_PROTECTION,
                APPerformanceProfile.MEMORY_PROTECTION
            )

        return APOptimizationDecision(
            profile = profile,
            memoryPressure = memoryPressure,
            inferenceThreads = threads,
            allowAdvancedLocalModels = !constrained && memoryPressure == APResourcePressure.NORMAL,
            allowBackgroundInference = profile == APPerformanceProfile.PERFORMANCE,
            releaseIdleModels = constrained || memoryPressure != APResourcePressure.NORMAL,
            reduceAudioProcessing = constrained,
            cloudFallbackSuggested = constrained,
            reason = "Profile=${profile.name}; RAM=${resources.availableRamMB}MB; " +
                "Thermal=${resources.thermalStatus}; Battery=${resources.batteryPercentage}"
        )
    }

    suspend fun optimizeOnce(): Result<APOptimizationDecision> =
        mutex.withLock {
            try {
                check(!released)
                val snapshot = captureResources()
                _resources.value = snapshot
                val next = evaluate(snapshot)
                _decision.value = next
                if (config.enableAdaptiveOptimization) {
                    applyDecision(next)
                }
                Result.success(next)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _errors.tryEmit(e.message ?: "Optimization error")
                Result.failure(e)
            }
        }

    private suspend fun applyDecision(next: APOptimizationDecision) {
        val previous = lastApplied
        val now = SystemClock.elapsedRealtime()

        val urgent =
            next.profile in setOf(
                APPerformanceProfile.THERMAL_PROTECTION,
                APPerformanceProfile.MEMORY_PROTECTION,
                APPerformanceProfile.ULTRA_LOW_POWER
            )

        if (
            !urgent &&
            previous != null &&
            previous.profile != next.profile &&
            now - lastProfileChangeMs < config.profileCooldownMs
        ) {
            return
        }

        if (previous?.inferenceThreads != next.inferenceThreads) {
            target.applyInferenceThreads(next.inferenceThreads)
        }
        if (previous?.allowAdvancedLocalModels != next.allowAdvancedLocalModels) {
            target.setAdvancedModelsEnabled(next.allowAdvancedLocalModels)
        }
        if (previous?.allowBackgroundInference != next.allowBackgroundInference) {
            target.setBackgroundInferenceEnabled(next.allowBackgroundInference)
        }
        if (previous?.reduceAudioProcessing != next.reduceAudioProcessing) {
            target.setReducedAudioProcessing(next.reduceAudioProcessing)
        }
        if (next.releaseIdleModels) {
            target.releaseIdleModels()
        }
        if (previous?.profile != next.profile) {
            lastProfileChangeMs = now
        }
        lastApplied = next
    }

    suspend fun start() =
        mutex.withLock {
            check(!released)
            if (monitoringJob?.isActive == true) {
                return@withLock
            }
            monitoringJob =
                scope.launch {
                    while (isActive) {
                        optimizeOnce()
                        delay(config.monitoringIntervalMs)
                    }
                }
        }

    suspend fun stop() {
        val job =
            mutex.withLock {
                monitoringJob.also { monitoringJob = null }
            }
        job?.cancelAndJoin()
    }

    suspend fun release() {
        stop()
        mutex.withLock {
            released = true
            scope.cancel()
        }
    }

    fun getDiagnostics(): Map<String, Any?> {
        return mapOf(
            "module" to "AP Runtime Optimization",
            "version" to "1.0.0",
            "resources" to resources.value,
            "recommendedDecision" to decision.value,
            "lastAppliedDecision" to lastApplied,
            "automaticCloudSwitch" to false,
            "monitoringActive" to (monitoringJob?.isActive == true)
        )
    }
}
