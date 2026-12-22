package com.accesspower.aura.voice

import android.os.Build

object APNativeDiagnostics {
    private val loaded: Boolean =
        try {
            System.loadLibrary("ap_aura_native")
            true
        } catch (e: UnsatisfiedLinkError) {
            false
        } catch (e: SecurityException) {
            false
        }

    private external fun nativeRuntimeAvailable(): Boolean
    private external fun nativeArchitecture(): String

    fun isAvailable(): Boolean {
        return loaded &&
            runCatching {
                nativeRuntimeAvailable()
            }.getOrDefault(false)
    }

    fun architecture(): String {
        if (!loaded) {
            return "unavailable"
        }
        return runCatching {
            nativeArchitecture()
        }.getOrDefault("unknown")
    }

    fun diagnostics(): Map<String, Any> {
        return mapOf(
            "module" to "AP Native Diagnostics",
            "libraryLoaded" to loaded,
            "nativeAvailable" to isAvailable(),
            "architecture" to architecture(),
            "supportedABIs" to Build.SUPPORTED_ABIS.toList(),
            "androidSDK" to Build.VERSION.SDK_INT
        )
    }
}
