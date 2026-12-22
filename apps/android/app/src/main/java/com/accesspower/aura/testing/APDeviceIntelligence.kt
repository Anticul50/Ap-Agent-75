package com.accesspower.aura.testing

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.os.StatFs

/**
 * Snapshot efectiv al resurselor hardware și sistem detectate la rulare.
 * Nu conține valori hardware introduse artificial pentru niciun model de telefon.
 */
data class APDeviceSnapshot(
    val manufacturer: String,
    val model: String,
    val androidVersion: String,
    val sdkVersion: Int,
    val supportedAbis: List<String>,
    val cpuCores: Int,
    val totalRamMB: Long,
    val availableRamMB: Long,
    val availableStorageMB: Long,
    val batteryPercentage: Int?,
    val batteryTemperatureC: Float?,
    val thermalStatus: Int?,
    val charging: Boolean?,
    val powerSaveMode: Boolean,
    val lowMemory: Boolean,
    val timestampMs: Long
) {
    val isArm64Supported: Boolean
        get() = supportedAbis.contains("arm64-v8a")
}

/**
 * Modul 026 (ADT-01, ADT-02, ADT-03, ADT-04):
 * Identificarea automată a resurselor disponibile pe dispozitivul Android.
 */
class APDeviceIntelligence(
    context: Context
) {
    private val appContext = context.applicationContext
    private val activityManager =
        appContext.getSystemService(ActivityManager::class.java)
    private val powerManager =
        appContext.getSystemService(PowerManager::class.java)

    fun snapshot(): APDeviceSnapshot {
        val memory = ActivityManager.MemoryInfo()
        activityManager?.getMemoryInfo(memory)

        val storageAvailableMB = try {
            val storage = StatFs(appContext.filesDir.absolutePath)
            storage.availableBytes / BYTES_PER_MIB
        } catch (_: Throwable) {
            0L
        }

        val battery = try {
            appContext.registerReceiver(
                null,
                IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            )
        } catch (_: Throwable) {
            null
        }

        val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val percentage =
            if (level >= 0 && scale > 0) {
                (level * 100) / scale
            } else {
                null
            }

        val temperature = battery
            ?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE)
            ?.takeIf { it != Int.MIN_VALUE }
            ?.div(10f)

        val status = battery?.getIntExtra(
            BatteryManager.EXTRA_STATUS,
            BatteryManager.BATTERY_STATUS_UNKNOWN
        )
        val charging = when (status) {
            BatteryManager.BATTERY_STATUS_CHARGING,
            BatteryManager.BATTERY_STATUS_FULL -> true
            BatteryManager.BATTERY_STATUS_DISCHARGING,
            BatteryManager.BATTERY_STATUS_NOT_CHARGING -> false
            else -> null
        }

        val thermal = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            powerManager?.currentThermalStatus
        } else {
            null
        }

        return APDeviceSnapshot(
            manufacturer = Build.MANUFACTURER ?: "unknown",
            model = Build.MODEL ?: "unknown",
            androidVersion = Build.VERSION.RELEASE ?: "unknown",
            sdkVersion = Build.VERSION.SDK_INT,
            supportedAbis = Build.SUPPORTED_ABIS?.toList() ?: emptyList(),
            cpuCores = Runtime.getRuntime().availableProcessors().coerceAtLeast(1),
            totalRamMB = memory.totalMem / BYTES_PER_MIB,
            availableRamMB = memory.availMem / BYTES_PER_MIB,
            availableStorageMB = storageAvailableMB,
            batteryPercentage = percentage,
            batteryTemperatureC = temperature,
            thermalStatus = thermal,
            charging = charging,
            powerSaveMode = powerManager?.isPowerSaveMode ?: false,
            lowMemory = memory.lowMemory,
            timestampMs = System.currentTimeMillis()
        )
    }

    fun supportsArm64(): Boolean {
        return Build.SUPPORTED_ABIS?.contains("arm64-v8a") == true
    }

    private companion object {
        const val BYTES_PER_MIB = 1048576L
    }
}
