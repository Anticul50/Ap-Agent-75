package com.accesspower.aura.testing

import android.os.Debug
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

enum class APResourcePressure {
    NORMAL,
    WARNING,
    HIGH,
    CRITICAL
}

/**
 * Indicatorii de memorie rămân separați:
 * - processRamMB: Total PSS (MiB)
 * - javaHeapUsedMB: Java/ART Heap utilizat (MiB)
 * - nativeHeapAllocatedMB: Native Heap alocat JNI/C++ (MiB)
 * Nu trebuie adunați între ei.
 * processCpuPercentOfOneCore este raportat la un singur nucleu (poate depăși 100% pe multicore).
 */
data class APRuntimeMetrics(
    val device: APDeviceSnapshot,
    val processRamMB: Double,
    val javaHeapUsedMB: Double,
    val nativeHeapAllocatedMB: Double,
    val processCpuPercentOfOneCore: Double?,
    val pressure: APResourcePressure,
    val timestampMs: Long
)

/**
 * Modul 026 (ADT-18, ADT-19, ADT-20, ADT-21):
 * Monitorizare continuă a memoriei, CPU, bateriei și presiunii termice.
 */
class APRuntimeResourceMonitor(
    private val device: APDeviceIntelligence,
    private val intervalMs: Long = 5000L,
    private val minimumAvailableRamMB: Long = 512L
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private val _metrics = MutableStateFlow<APRuntimeMetrics?>(null)
    val metrics = _metrics.asStateFlow()

    private var monitoringJob: Job? = null

    init {
        require(intervalMs >= 1000L) { "intervalMs trebuie sa fie cel putin 1000 ms" }
        require(minimumAvailableRamMB > 0L) { "minimumAvailableRamMB trebuie sa fie > 0" }
    }

    @Synchronized
    fun start() {
        if (monitoringJob?.isActive == true) return
        monitoringJob = scope.launch {
            var previousCpu = Process.getElapsedCpuTime()
            var previousTime = SystemClock.elapsedRealtime()
            while (isActive) {
                delay(intervalMs)
                val now = SystemClock.elapsedRealtime()
                val cpu = Process.getElapsedCpuTime()
                val elapsed = now - previousTime
                val cpuDelta = cpu - previousCpu
                val cpuPercent = if (elapsed > 0L && cpuDelta >= 0L) {
                    cpuDelta * 100.0 / elapsed
                } else {
                    null
                }
                previousCpu = cpu
                previousTime = now

                val memory = Debug.MemoryInfo()
                Debug.getMemoryInfo(memory)
                val runtime = Runtime.getRuntime()
                val heap = (runtime.totalMemory() - runtime.freeMemory()).coerceAtLeast(0L)
                val snapshot = device.snapshot()
                val pressure = evaluatePressure(snapshot)

                _metrics.value = APRuntimeMetrics(
                    device = snapshot,
                    processRamMB = memory.totalPss / 1024.0,
                    javaHeapUsedMB = heap / BYTES_PER_MIB,
                    nativeHeapAllocatedMB = Debug.getNativeHeapAllocatedSize() / BYTES_PER_MIB,
                    processCpuPercentOfOneCore = cpuPercent,
                    pressure = pressure,
                    timestampMs = System.currentTimeMillis()
                )
            }
        }
    }

    fun evaluatePressure(snapshot: APDeviceSnapshot): APResourcePressure {
        val thermal = snapshot.thermalStatus ?: 0
        val tempC = snapshot.batteryTemperatureC
        return when {
            snapshot.lowMemory ||
                snapshot.availableRamMB < minimumAvailableRamMB ||
                thermal >= PowerManager.THERMAL_STATUS_CRITICAL ||
                (tempC != null && tempC >= 45.0f) -> APResourcePressure.CRITICAL

            thermal >= PowerManager.THERMAL_STATUS_SEVERE ||
                snapshot.availableRamMB < minimumAvailableRamMB * 2 ||
                (tempC != null && tempC >= 42.0f) -> APResourcePressure.HIGH

            snapshot.powerSaveMode ||
                thermal >= PowerManager.THERMAL_STATUS_MODERATE ||
                (snapshot.batteryPercentage != null && snapshot.batteryPercentage <= 20) ||
                (tempC != null && tempC >= 39.0f) -> APResourcePressure.WARNING

            else -> APResourcePressure.NORMAL
        }
    }

    @Synchronized
    fun stop() {
        monitoringJob?.cancel()
        monitoringJob = null
    }

    fun release() {
        stop()
        scope.cancel()
    }

    private companion object {
        const val BYTES_PER_MIB = 1048576.0
    }
}
