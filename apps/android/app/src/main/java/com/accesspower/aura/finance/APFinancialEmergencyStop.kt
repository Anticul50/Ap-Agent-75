package com.accesspower.aura.finance

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

enum class APFinancialProtectionState {
    NORMAL,
    WARNING,
    BLOCKING,
    BLOCKED,
    BLOCKED_UNCONFIRMED
}

interface APFinancialProtectionTarget {
    suspend fun blockNewCloudRequests()
    suspend fun cancelActiveCloudRequests()
    suspend fun verifyBackendBlocked(): Boolean
}

data class APFinancialEmergencyEvent(
    val reason: String,
    val timestampMs: Long,
    val newRequestsBlocked: Boolean,
    val cancellationRequested: Boolean,
    val backendBlockVerified: Boolean
)

class APFinancialEmergencyStop(
    private val target: APFinancialProtectionTarget
) {
    private val mutex = Mutex()
    private val _state = MutableStateFlow(APFinancialProtectionState.NORMAL)
    val state = _state.asStateFlow()

    private val _lastEvent = MutableStateFlow<APFinancialEmergencyEvent?>(null)
    val lastEvent = _lastEvent.asStateFlow()

    suspend fun activate(reason: String): APFinancialEmergencyEvent =
        mutex.withLock {
            require(reason.isNotBlank())
            _state.value = APFinancialProtectionState.BLOCKING

            withContext(NonCancellable) {
                val blocked = attempt { target.blockNewCloudRequests() }
                val cancelled = attempt { target.cancelActiveCloudRequests() }
                val backendVerified =
                    try {
                        withTimeout(5000) {
                            target.verifyBackendBlocked()
                        }
                    } catch (e: Exception) {
                        false
                    }

                val event = APFinancialEmergencyEvent(
                    reason = reason,
                    timestampMs = System.currentTimeMillis(),
                    newRequestsBlocked = blocked,
                    cancellationRequested = cancelled,
                    backendBlockVerified = backendVerified
                )

                _lastEvent.value = event
                _state.value =
                    if (blocked && backendVerified) {
                        APFinancialProtectionState.BLOCKED
                    } else {
                        APFinancialProtectionState.BLOCKED_UNCONFIRMED
                    }

                event
            }
        }

    private suspend fun attempt(operation: suspend () -> Unit): Boolean {
        return try {
            withTimeout(5000) {
                operation()
            }
            true
        } catch (e: Exception) {
            false
        }
    }
}
