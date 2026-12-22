package com.accesspower.aura.release

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

data class APModelLeaseRecord(
    val leaseId: String,
    val modelId: String,
    val holder: String,
    val acquiredAtMs: Long
)

data class APModelVerificationMetadata(
    val modelId: String,
    val version: String,
    val provenance: String,
    val spdxLicense: String,
    val licenseReviewed: Boolean,
    val sha256Verified: Boolean,
    val sizeBytes: Long,
    val language: String,
    val quantization: String,
    val hardwareCompatible: Boolean,
    val installedLocally: Boolean
)

/**
 * Modul 027 (§06 Universal Model Registry):
 * Gestionează ownership-ul și lease-urile active pentru modelele neuronale,
 * prevenind eliberarea sau dezîncărcarea modelelor aflate în execuție activă.
 */
class APModelLeaseRegistry {
    private val mutex = Mutex()
    private val catalog = linkedMapOf<String, APModelVerificationMetadata>()
    private val activeLeases = linkedMapOf<String, MutableList<APModelLeaseRecord>>()
    private var leaseSeq = 0L

    suspend fun registerModel(metadata: APModelVerificationMetadata): Boolean = mutex.withLock {
        if (!metadata.licenseReviewed || metadata.spdxLicense.isBlank() || !metadata.hardwareCompatible) {
            return@withLock false
        }
        catalog[metadata.modelId] = metadata
        true
    }

    suspend fun getModel(modelId: String): APModelVerificationMetadata? = mutex.withLock {
        catalog[modelId]
    }

    suspend fun acquireLease(modelId: String, holder: String): APModelLeaseRecord? = mutex.withLock {
        val meta = catalog[modelId] ?: return@withLock null
        if (!meta.licenseReviewed || !meta.hardwareCompatible || !meta.sha256Verified) {
            return@withLock null
        }
        leaseSeq += 1L
        val record = APModelLeaseRecord(
            leaseId = "lease-${modelId}-${leaseSeq}",
            modelId = modelId,
            holder = holder,
            acquiredAtMs = System.currentTimeMillis()
        )
        activeLeases.getOrPut(modelId) { mutableListOf() }.add(record)
        record
    }

    suspend fun releaseLease(modelId: String, leaseId: String): Boolean = mutex.withLock {
        val list = activeLeases[modelId] ?: return@withLock false
        val removed = list.removeAll { it.leaseId == leaseId }
        if (list.isEmpty()) {
            activeLeases.remove(modelId)
        }
        removed
    }

    suspend fun activeLeaseCount(modelId: String): Int = mutex.withLock {
        activeLeases[modelId]?.size ?: 0
    }

    suspend fun canSafelyUnload(modelId: String): Boolean = mutex.withLock {
        (activeLeases[modelId]?.isEmpty() ?: true)
    }

    suspend fun isAnyModelActive(): Boolean = mutex.withLock {
        activeLeases.values.any { it.isNotEmpty() }
    }
}
