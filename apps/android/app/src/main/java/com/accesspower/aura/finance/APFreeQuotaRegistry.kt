package com.accesspower.aura.finance

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Clock
import java.util.UUID

enum class APQuotaUnit {
    REQUESTS,
    INPUT_TOKENS,
    OUTPUT_TOKENS,
    TOTAL_TOKENS,
    AUDIO_SECONDS,
    COMPUTE_SECONDS,
    CREDIT_MICRO_EUR
}

data class APFreeQuota(
    val id: String,
    val provider: String,
    val accountScope: String,
    val modelId: String,
    val unit: APQuotaUnit,
    val maximumUnits: Long,
    val consumedUnits: Long,
    val validFromMs: Long,
    val validUntilMs: Long,
    val verifiedAtMs: Long,
    val sourceReference: String,
    val verified: Boolean,
    val guaranteedNoOverageBilling: Boolean
)

data class APQuotaRequirement(
    val quotaId: String,
    val units: Long
)

data class APQuotaReservation(
    val id: String,
    val requirements: Map<String, Long>,
    val createdAtMs: Long
)

data class APQuotaDecision(
    val allowed: Boolean,
    val reservation: APQuotaReservation? = null,
    val reason: String? = null
)

class APFreeQuotaRegistry(
    private val clock: Clock = Clock.systemUTC(),
    private val maximumVerificationAgeMs: Long = 3600000
) {
    private val mutex = Mutex()
    private val quotas = linkedMapOf<String, APFreeQuota>()
    private val reservations = linkedMapOf<String, APQuotaReservation>()

    init {
        require(maximumVerificationAgeMs > 0)
    }

    suspend fun register(quota: APFreeQuota) =
        mutex.withLock {
            require(quota.id.isNotBlank())
            require(quota.accountScope.isNotBlank())
            require(quota.maximumUnits >= 0)
            require(quota.consumedUnits >= 0)
            require(quota.validUntilMs > quota.validFromMs)
            require(quota.sourceReference.isNotBlank())
            require(reservations.values.none { quota.id in it.requirements }) {
                "Există rezervări active"
            }

            val previous = quotas[quota.id]
            if (previous != null) {
                require(
                    previous.provider == quota.provider &&
                        previous.accountScope == quota.accountScope &&
                        previous.modelId == quota.modelId &&
                        previous.unit == quota.unit
                )
                require(quota.verifiedAtMs >= previous.verifiedAtMs)
                if (previous.validFromMs == quota.validFromMs) {
                    require(quota.consumedUnits >= previous.consumedUnits)
                }
            }

            quotas[quota.id] = quota
        }

    private fun isEligible(quota: APFreeQuota, now: Long): Boolean {
        return quota.verified &&
            quota.guaranteedNoOverageBilling &&
            now >= quota.validFromMs &&
            now < quota.validUntilMs &&
            quota.verifiedAtMs <= now &&
            now - quota.verifiedAtMs <= maximumVerificationAgeMs
    }

    private fun reservedUnits(quotaId: String): Long {
        return reservations.values.fold(0L) { total, reservation ->
            Math.addExact(total, reservation.requirements[quotaId] ?: 0L)
        }
    }

    suspend fun reserve(requirements: List<APQuotaRequirement>): APQuotaDecision =
        mutex.withLock {
            require(requirements.isNotEmpty())
            require(requirements.all { it.units > 0 })

            val requested = requirements
                .groupBy { it.quotaId }
                .mapValues { (_, items) ->
                    items.fold(0L) { total, item ->
                        Math.addExact(total, item.units)
                    }
                }

            val now = clock.millis()
            for ((quotaId, units) in requested) {
                val quota = quotas[quotaId]
                    ?: return@withLock APQuotaDecision(
                        allowed = false,
                        reason = "Cotă necunoscută"
                    )

                if (!isEligible(quota, now)) {
                    return@withLock APQuotaDecision(
                        allowed = false,
                        reason = "Cotă neverificată sau expirată"
                    )
                }

                val remaining = quota.maximumUnits - quota.consumedUnits
                val reserved = reservedUnits(quotaId)
                if (remaining < 0 || reserved > remaining || units > remaining - reserved) {
                    return@withLock APQuotaDecision(
                        allowed = false,
                        reason = "Cotă gratuită insuficientă"
                    )
                }
            }

            // Rezervă toate cotele simultan sau nu rezervă nimic.
            val reservation = APQuotaReservation(
                id = UUID.randomUUID().toString(),
                requirements = requested.toMap(),
                createdAtMs = now
            )
            reservations[reservation.id] = reservation

            APQuotaDecision(
                allowed = true,
                reservation = reservation
            )
        }

    suspend fun settle(
        reservationId: String,
        actualUsage: Map<String, Long>,
        providerUsageVerified: Boolean
    ): Boolean =
        mutex.withLock {
            if (!providerUsageVerified) {
                return@withLock false
            }
            val reservation = reservations[reservationId] ?: return@withLock false
            require(actualUsage.keys == reservation.requirements.keys)
            require(actualUsage.values.all { it >= 0 })

            val updated = actualUsage.mapValues { (quotaId, units) ->
                val quota = requireNotNull(quotas[quotaId])
                quota.copy(consumedUnits = Math.addExact(quota.consumedUnits, units))
            }

            quotas.putAll(updated)
            reservations.remove(reservationId)
            true
        }

    suspend fun releaseUnsubmitted(
        reservationId: String,
        confirmedNotSubmitted: Boolean
    ): Boolean =
        mutex.withLock {
            if (!confirmedNotSubmitted) {
                return@withLock false
            }
            reservations.remove(reservationId) != null
        }

    suspend fun remaining(quotaId: String): Long? =
        mutex.withLock {
            val quota = quotas[quotaId] ?: return@withLock null
            if (!isEligible(quota, clock.millis())) {
                return@withLock null
            }
            (quota.maximumUnits - quota.consumedUnits - reservedUnits(quotaId))
                .coerceAtLeast(0)
        }
}
