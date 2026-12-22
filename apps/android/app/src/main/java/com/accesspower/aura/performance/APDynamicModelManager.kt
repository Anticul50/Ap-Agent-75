package com.accesspower.aura.performance

import android.os.SystemClock
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.atomic.AtomicBoolean

interface APManagedNeuralModel {
    val id: String
    val estimatedRamMB: Long
    suspend fun load()
    suspend fun unload()
    fun isLoaded(): Boolean
}

data class APManagedModelStatus(
    val id: String,
    val loaded: Boolean,
    val activeLeases: Int,
    val estimatedRamMB: Long,
    val lastUsedMs: Long,
    val pinned: Boolean
)

class APDynamicModelManager(
    private val maximumModelRamMB: Long = 1024
) {
    private data class Entry(
        val model: APManagedNeuralModel,
        var leases: Int = 0,
        var lastUsedMs: Long = 0,
        var pinned: Boolean = false
    )

    private val mutex = Mutex()
    private val entries = linkedMapOf<String, Entry>()

    init {
        require(maximumModelRamMB > 0)
    }

    suspend fun register(
        model: APManagedNeuralModel,
        pinned: Boolean = false
    ) = mutex.withLock {
        require(model.id !in entries)
        require(model.estimatedRamMB > 0)
        require(!model.isLoaded())

        entries[model.id] = Entry(
            model = model,
            pinned = pinned
        )
    }

    private fun estimatedLoadedRamMB(): Long {
        return entries.values
            .filter { it.model.isLoaded() }
            .sumOf { it.model.estimatedRamMB }
    }

    suspend fun acquire(modelId: String): APModelLease =
        mutex.withLock {
            val entry = requireNotNull(entries[modelId])

            if (!entry.model.isLoaded()) {
                val required = entry.model.estimatedRamMB
                evictIdleModels(required)

                check(estimatedLoadedRamMB() + required <= maximumModelRamMB) {
                    "Bugetul RAM pentru modele este insuficient"
                }

                try {
                    entry.model.load()
                    check(entry.model.isLoaded())
                } catch (e: Throwable) {
                    withContext(NonCancellable) {
                        runCatching {
                            entry.model.unload()
                        }
                    }
                    throw e
                }
            }

            entry.leases++
            entry.lastUsedMs = SystemClock.elapsedRealtime()

            APModelLease(
                modelId = modelId,
                onRelease = { releaseLease(modelId) }
            )
        }

    private suspend fun evictIdleModels(requiredRamMB: Long) {
        val candidates = entries.values
            .filter { it.leases == 0 && !it.pinned && it.model.isLoaded() }
            .sortedBy { it.lastUsedMs }

        for (entry in candidates) {
            if (estimatedLoadedRamMB() + requiredRamMB <= maximumModelRamMB) {
                break
            }
            entry.model.unload()
        }
    }

    private suspend fun releaseLease(modelId: String) =
        mutex.withLock {
            val entry = requireNotNull(entries[modelId])
            check(entry.leases > 0)
            entry.leases--
            entry.lastUsedMs = SystemClock.elapsedRealtime()
        }

    suspend fun releaseIdleModels() =
        mutex.withLock {
            for (entry in entries.values) {
                if (entry.leases == 0 && !entry.pinned && entry.model.isLoaded()) {
                    entry.model.unload()
                }
            }
        }

    suspend fun getStatus(): List<APManagedModelStatus> =
        mutex.withLock {
            entries.values.map {
                APManagedModelStatus(
                    id = it.model.id,
                    loaded = it.model.isLoaded(),
                    activeLeases = it.leases,
                    estimatedRamMB = it.model.estimatedRamMB,
                    lastUsedMs = it.lastUsedMs,
                    pinned = it.pinned
                )
            }
        }
}

class APModelLease internal constructor(
    val modelId: String,
    private val onRelease: suspend () -> Unit
) {
    private val released = AtomicBoolean(false)

    suspend fun release() {
        if (released.compareAndSet(false, true)) {
            withContext(NonCancellable) {
                onRelease()
            }
        }
    }
}
