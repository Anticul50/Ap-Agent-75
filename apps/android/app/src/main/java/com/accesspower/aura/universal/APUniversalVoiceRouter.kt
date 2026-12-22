package com.accesspower.aura.universal

import com.accesspower.aura.voice.protection.APGeminiLiveProtectionGuard

enum class APUniversalRoutingMode {
    AUTO,
    MANUAL,
    LOCAL_ONLY,
    LOCAL_FIRST,
    FREE_ONLY,
    CLOUD_AUTHORIZED,
    HYBRID,
    NATIVE_VOICE,
    SELF_HOSTED,
    CUSTOM_PROVIDER,
    CUSTOM_PIPELINE
}

data class APCircuitBreakerState(
    val providerId: String,
    val consecutiveFailures: Int,
    val openUntilMs: Long,
    val maxRetries: Int = 3
)

/**
 * Modul 028 (§15 Universal Voice Router, §17 Session Machine, §21 Circuit Breaker):
 * Nu se activează implicit peste infrastructura Gemini Live protejată;
 * permite rutare opțională, comutare controlată și revenire imediată la Gemini Live.
 */
class APUniversalVoiceRouter(
    private val protectionGuard: APGeminiLiveProtectionGuard
) {
    private var mode: APUniversalRoutingMode = APUniversalRoutingMode.MANUAL
    private var sessionState: APUniversalSessionState = APUniversalSessionState.IDLE
    private var activeSessionId: String? = null
    private val breakers = mutableMapOf<String, APCircuitBreakerState>()

    @Synchronized
    fun currentMode(): APUniversalRoutingMode = mode

    @Synchronized
    fun currentSessionState(): APUniversalSessionState = sessionState

    @Synchronized
    fun setMode(newMode: APUniversalRoutingMode, explicitUserSelection: Boolean): Boolean {
        if (!explicitUserSelection) return false
        mode = newMode
        return true
    }

    @Synchronized
    fun beginSession(sessionId: String): Boolean {
        if (sessionState != APUniversalSessionState.IDLE && sessionState != APUniversalSessionState.CLOSED) {
            return false // Previne sesiuni duplicate
        }
        activeSessionId = sessionId
        sessionState = APUniversalSessionState.AUTHORIZING
        return true
    }

    @Synchronized
    fun transitionSession(target: APUniversalSessionState): Boolean {
        val allowed = when (sessionState) {
            APUniversalSessionState.IDLE -> target == APUniversalSessionState.AUTHORIZING
            APUniversalSessionState.AUTHORIZING ->
                target == APUniversalSessionState.CONNECTING || target == APUniversalSessionState.CLOSING
            APUniversalSessionState.CONNECTING ->
                target == APUniversalSessionState.ACTIVE ||
                    target == APUniversalSessionState.RECOVERING ||
                    target == APUniversalSessionState.CLOSING
            APUniversalSessionState.ACTIVE ->
                target == APUniversalSessionState.INTERRUPTING ||
                    target == APUniversalSessionState.RECOVERING ||
                    target == APUniversalSessionState.CLOSING
            APUniversalSessionState.INTERRUPTING ->
                target == APUniversalSessionState.ACTIVE || target == APUniversalSessionState.CLOSING
            APUniversalSessionState.RECOVERING ->
                target == APUniversalSessionState.CONNECTING || target == APUniversalSessionState.CLOSING
            APUniversalSessionState.CLOSING -> target == APUniversalSessionState.CLOSED
            APUniversalSessionState.CLOSED -> target == APUniversalSessionState.IDLE
        }
        if (!allowed) return false
        sessionState = target
        if (target == APUniversalSessionState.CLOSED || target == APUniversalSessionState.IDLE) {
            activeSessionId = null
        }
        return true
    }

    @Synchronized
    fun recordFailure(providerId: String, nowMs: Long, baseBackoffMs: Long = 2000L): APCircuitBreakerState {
        val prev = breakers[providerId] ?: APCircuitBreakerState(providerId, 0, 0L)
        val failures = prev.consecutiveFailures + 1
        val backoff = baseBackoffMs * (1L shl failures.coerceAtMost(4))
        val next = prev.copy(
            consecutiveFailures = failures,
            openUntilMs = if (failures >= prev.maxRetries) nowMs + backoff else 0L
        )
        breakers[providerId] = next
        return next
    }

    @Synchronized
    fun isCircuitOpen(providerId: String, nowMs: Long): Boolean {
        val state = breakers[providerId] ?: return false
        return state.openUntilMs > nowMs
    }

    @Synchronized
    fun resetCircuit(providerId: String) {
        breakers.remove(providerId)
    }

    @Synchronized
    fun revertToProtectedGeminiLive(): String {
        val decision = protectionGuard.revertToProtectedGeminiLive()
        return decision.activeProviderId
    }
}
