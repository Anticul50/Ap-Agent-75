package com.accesspower.aura.release

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

enum class APLocalFirstExecutionMode {
    LOCAL_ONLY,
    LOCAL_FIRST,
    HYBRID,
    CLOUD_AUTHORIZED
}

enum class APCompositionState {
    UNINITIALIZED,
    INITIALIZING,
    READY,
    ACTIVE,
    STOPPING,
    DEGRADED,
    RECOVERING,
    RELEASED
}

interface APManagedComponent {
    val id: String
    val uniqueResourceOwner: String
    suspend fun initialize()
    suspend fun shutdown()
    suspend fun healthCheck(): Boolean
}

data class APCompositionConfig(
    val language: String = "ro-RO",
    val executionMode: APLocalFirstExecutionMode = APLocalFirstExecutionMode.LOCAL_FIRST,
    val defaultMonthlyBudgetEUR: Double = 0.0,
    val maxAuthorizableMonthlyBudgetEUR: Double = 6.0,
    val autoStartMicrophone: Boolean = false,
    val autoCloudFallbackOnLocalError: Boolean = false,
    val wakeWordModelValidatedForRomanian: Boolean = false
)

interface APCompositionFactory {
    fun createOrderedComponents(
        config: APCompositionConfig,
        leaseRegistry: APModelLeaseRegistry
    ): List<APManagedComponent>
}

data class APCompositionSnapshot(
    val state: APCompositionState,
    val executionMode: APLocalFirstExecutionMode,
    val microphoneActive: Boolean,
    val wakeWordEnabled: Boolean,
    val initializedComponentIds: List<String>,
    val lastError: String?
)

/**
 * Modul 027 (§02 Unified Composition Root & §05 Local-First Governance):
 * Punct unic de inițializare cu ownership unic pe resurse, rollback determinist la eroare,
 * shutdown controlat, blocare a pornirii automate a microfonului și fără comutare automată pe cloud.
 */
class APCompositionRoot(
    private val factory: APCompositionFactory,
    private val leaseRegistry: APModelLeaseRegistry = APModelLeaseRegistry(),
    private val initialConfig: APCompositionConfig = APCompositionConfig()
) {
    private val mutex = Mutex()
    private var state = APCompositionState.UNINITIALIZED
    private var executionMode = initialConfig.executionMode
    private var microphoneActive = false
    private var wakeWordEnabled = false
    private var lastError: String? = null
    private val initializedComponents = mutableListOf<APManagedComponent>()

    init {
        require(!initialConfig.autoStartMicrophone) {
            "Microfonul nu poate fi pornit automat la inițializare."
        }
        require(!initialConfig.autoCloudFallbackOnLocalError) {
            "Comutarea automată către cloud la eroare locală este interzisă."
        }
        require(initialConfig.defaultMonthlyBudgetEUR == 0.0) {
            "Bugetul implicit trebuie să rămână 0 EUR."
        }
        require(initialConfig.maxAuthorizableMonthlyBudgetEUR <= 6.0) {
            "Plafonul maxim autorizabil în v1.0.0-RC1 este 6 EUR."
        }
    }

    suspend fun initialize(): APCompositionSnapshot = mutex.withLock {
        if (state == APCompositionState.READY || state == APCompositionState.ACTIVE) {
            return@withLock snapshotLocked()
        }

        state = APCompositionState.INITIALIZING
        lastError = null
        initializedComponents.clear()

        val components = factory.createOrderedComponents(initialConfig, leaseRegistry)
        val seenIds = mutableSetOf<String>()
        val seenOwners = mutableSetOf<String>()

        for (component in components) {
            if (!seenIds.add(component.id)) {
                state = APCompositionState.DEGRADED
                lastError = "Inițializare duplicată blocată pentru componenta ${component.id}."
                rollbackLocked()
                return@withLock snapshotLocked()
            }
            if (component.uniqueResourceOwner.isNotBlank() && !seenOwners.add(component.uniqueResourceOwner)) {
                state = APCompositionState.DEGRADED
                lastError = "Ownership duplicat blocat pentru resursa ${component.uniqueResourceOwner}."
                rollbackLocked()
                return@withLock snapshotLocked()
            }
        }

        for (component in components) {
            try {
                component.initialize()
                initializedComponents += component
            } catch (ex: Throwable) {
                lastError = "Eroare la inițializarea ${component.id}: ${ex.message ?: ex::class.simpleName}"
                rollbackLocked()
                state = APCompositionState.DEGRADED
                return@withLock snapshotLocked()
            }
        }

        // Microfonul rămâne oprit până la activarea explicită a utilizatorului.
        microphoneActive = false
        wakeWordEnabled = initialConfig.wakeWordModelValidatedForRomanian
        state = APCompositionState.READY
        snapshotLocked()
    }

    suspend fun requestMicrophoneActivation(userAuthorized: Boolean): Boolean = mutex.withLock {
        if (!userAuthorized || (state != APCompositionState.READY && state != APCompositionState.ACTIVE)) {
            return@withLock false
        }
        microphoneActive = true
        state = APCompositionState.ACTIVE
        true
    }

    suspend fun stopMicrophone(): Unit = mutex.withLock {
        microphoneActive = false
        if (state == APCompositionState.ACTIVE) {
            state = APCompositionState.READY
        }
    }

    suspend fun setExecutionMode(
        mode: APLocalFirstExecutionMode,
        explicitCloudConsentAndCostGuardVerified: Boolean
    ): Boolean = mutex.withLock {
        if ((mode == APLocalFirstExecutionMode.HYBRID || mode == APLocalFirstExecutionMode.CLOUD_AUTHORIZED) &&
            !explicitCloudConsentAndCostGuardVerified
        ) {
            return@withLock false
        }
        executionMode = mode
        true
    }

    suspend fun handleLocalFailure(): APLocalFirstExecutionMode = mutex.withLock {
        // Nu activează niciodată automat cloud-ul la o eroare locală.
        if (executionMode == APLocalFirstExecutionMode.LOCAL_FIRST) {
            executionMode = APLocalFirstExecutionMode.LOCAL_ONLY
        }
        state = APCompositionState.DEGRADED
        executionMode
    }

    suspend fun shutdown(): APCompositionSnapshot = mutex.withLock {
        state = APCompositionState.STOPPING
        microphoneActive = false
        wakeWordEnabled = false
        rollbackLocked()
        state = APCompositionState.RELEASED
        snapshotLocked()
    }

    suspend fun snapshot(): APCompositionSnapshot = mutex.withLock { snapshotLocked() }

    private suspend fun rollbackLocked() {
        for (component in initializedComponents.asReversed()) {
            try {
                component.shutdown()
            } catch (_: Throwable) {
                // Continuăm rollback-ul controlat pentru eliberarea tuturor resurselor.
            }
        }
        initializedComponents.clear()
    }

    private fun snapshotLocked(): APCompositionSnapshot = APCompositionSnapshot(
        state = state,
        executionMode = executionMode,
        microphoneActive = microphoneActive,
        wakeWordEnabled = wakeWordEnabled,
        initializedComponentIds = initializedComponents.map { it.id },
        lastError = lastError
    )
}
