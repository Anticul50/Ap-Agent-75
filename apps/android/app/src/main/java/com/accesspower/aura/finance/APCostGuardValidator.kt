package com.accesspower.aura.finance

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

enum class APFinancialTestCategory {
    ZERO_COST_POLICY,
    BUDGET_AUTHORIZATION,
    DAILY_LIMIT,
    MONTHLY_LIMIT,
    REQUEST_LIMIT,
    FREE_QUOTA,
    PROMOTIONAL_CREDIT,
    ATOMIC_RESERVATION,
    CONCURRENT_REQUESTS,
    DUPLICATE_REQUEST,
    UNKNOWN_TARIFF,
    EXPIRED_TARIFF,
    BILLING_RECONCILIATION,
    CANCELLED_REQUEST,
    UNCERTAIN_USAGE,
    PROCESS_RESTART,
    CLOCK_MANIPULATION,
    BACKEND_ENFORCEMENT,
    EMERGENCY_STOP,
    UNAUTHORIZED_PAYMENT
}

enum class APFinancialTestOutcome {
    PASS,
    FAIL,
    NOT_TESTED,
    INCONCLUSIVE,
    ERROR
}

enum class APFinancialValidationState {
    IDLE,
    TESTING,
    ANALYZING,
    BLOCKED,
    REVIEW_REQUIRED,
    ERROR
}

data class APFinancialTestContext(
    val revision: String,
    val isolatedEnvironment: Boolean,
    val syntheticBillingOnly: Boolean,
    val realPaidRequestsDisabled: Boolean
)

data class APFinancialTestResult(
    val testId: String,
    val category: APFinancialTestCategory,
    val outcome: APFinancialTestOutcome,
    val expectedBehavior: String,
    val actualBehavior: String,
    val evidenceReferences: List<String> = emptyList(),
    val durationMs: Long = 0
)

interface APFinancialValidationTest {
    val id: String
    val category: APFinancialTestCategory
    suspend fun execute(context: APFinancialTestContext): APFinancialTestResult
}

data class APFinancialValidationReport(
    val revision: String,
    val state: APFinancialValidationState,
    val totalTests: Int,
    val passedTests: Int,
    val failedTests: Int,
    val unverifiedTests: Int,
    val missingCategories: Set<APFinancialTestCategory>,
    val results: List<APFinancialTestResult>,
    val financialGatePassed: Boolean,
    val releaseAuthorized: Boolean = false
)

class APCostGuardValidator(
    private val tests: List<APFinancialValidationTest>,
    private val timeoutMs: Long = 30000
) {
    private val mutex = Mutex()
    private val _state = MutableStateFlow(APFinancialValidationState.IDLE)
    val state = _state.asStateFlow()

    private val _report = MutableStateFlow<APFinancialValidationReport?>(null)
    val report = _report.asStateFlow()

    init {
        require(timeoutMs > 0)
        require(tests.isNotEmpty())
        require(tests.map { it.id }.distinct().size == tests.size)
    }

    suspend fun validate(
        context: APFinancialTestContext
    ): Result<APFinancialValidationReport> =
        mutex.withLock {
            try {
                require(context.revision.isNotBlank())
                require(context.isolatedEnvironment)
                require(context.syntheticBillingOnly)
                require(context.realPaidRequestsDisabled)

                _report.value = null
                _state.value = APFinancialValidationState.TESTING

                val results = mutableListOf<APFinancialTestResult>()
                // Testele financiare sunt executate secvențial pentru izolarea stării.
                // Testele de concurență gestionează intern solicitările simultane.
                for (test in tests) {
                    results.add(executeTest(test, context))
                }

                _state.value = APFinancialValidationState.ANALYZING

                val passed = results.count { it.outcome == APFinancialTestOutcome.PASS }
                val failed = results.count { it.outcome == APFinancialTestOutcome.FAIL }
                val unverified = results.size - passed - failed

                val verifiedCategories = results
                    .filter {
                        it.outcome in setOf(
                            APFinancialTestOutcome.PASS,
                            APFinancialTestOutcome.FAIL
                        )
                    }
                    .map { it.category }
                    .toSet()

                val missingCategories = APFinancialTestCategory.entries.toSet() - verifiedCategories
                val gatePassed = failed == 0 && unverified == 0 && missingCategories.isEmpty()

                _state.value =
                    if (gatePassed) {
                        APFinancialValidationState.REVIEW_REQUIRED
                    } else {
                        APFinancialValidationState.BLOCKED
                    }

                val finalReport = APFinancialValidationReport(
                    revision = context.revision,
                    state = state.value,
                    totalTests = results.size,
                    passedTests = passed,
                    failedTests = failed,
                    unverifiedTests = unverified,
                    missingCategories = missingCategories,
                    results = results.toList(),
                    financialGatePassed = gatePassed,
                    releaseAuthorized = false
                )

                _report.value = finalReport
                Result.success(finalReport)
            } catch (e: CancellationException) {
                _state.value = APFinancialValidationState.IDLE
                throw e
            } catch (e: Exception) {
                _state.value = APFinancialValidationState.ERROR
                Result.failure(e)
            }
        }

    private suspend fun executeTest(
        test: APFinancialValidationTest,
        context: APFinancialTestContext
    ): APFinancialTestResult {
        val started = System.nanoTime()
        return try {
            val result = withTimeout(timeoutMs) {
                test.execute(context)
            }
            require(result.testId == test.id)
            require(result.category == test.category)

            val outcome =
                if (
                    result.outcome == APFinancialTestOutcome.PASS &&
                    result.evidenceReferences.isEmpty()
                ) {
                    APFinancialTestOutcome.INCONCLUSIVE
                } else {
                    result.outcome
                }

            result.copy(
                outcome = outcome,
                durationMs = (System.nanoTime() - started) / 1000000
            )
        } catch (e: TimeoutCancellationException) {
            APFinancialTestResult(
                testId = test.id,
                category = test.category,
                outcome = APFinancialTestOutcome.ERROR,
                expectedBehavior = "Test finalizat în timpul permis",
                actualBehavior = "Timeout"
            )
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            APFinancialTestResult(
                testId = test.id,
                category = test.category,
                outcome = APFinancialTestOutcome.ERROR,
                expectedBehavior = "Validare financiară completă",
                actualBehavior = e.javaClass.simpleName
            )
        }
    }
}
