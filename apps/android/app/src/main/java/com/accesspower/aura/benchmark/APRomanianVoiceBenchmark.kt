package com.accesspower.aura.benchmark

import java.text.Normalizer
import java.util.Locale

enum class APRomanianTestCategory {
    GENERAL_CONVERSATION,
    PROFESSIONAL_VOCABULARY,
    ACCESSIBILITY,
    BUSINESS,
    LEGAL,
    TECHNOLOGY,
    PROPER_NAMES,
    NUMBERS,
    DATES,
    ABBREVIATIONS,
    REGIONAL_ACCENTS,
    SPONTANEOUS_SPEECH,
    VOICE_COMMANDS,
    BACKGROUND_NOISE,
    CONTINUOUS_CONVERSATION
}

data class APRomanianTestCase(
    val id: String,
    val referenceText: String,
    val audioPath: String? = null,
    val category: APRomanianTestCategory,
    val expectedEntities: List<String> = emptyList(),
    val speakerId: String? = null,
    val noiseLevel: String? = null,
    val durationSeconds: Double? = null
)

data class APEditDistanceResult(
    val substitutions: Int,
    val deletions: Int,
    val insertions: Int,
    val referenceLength: Int
) {
    val totalErrors: Int
        get() = substitutions + deletions + insertions

    val errorRate: Double?
        get() =
            if (referenceLength > 0) {
                totalErrors.toDouble() / referenceLength
            } else {
                null
            }
}

data class APRomanianVoiceResult(
    val testId: String,
    val provider: String,
    val modelId: String,
    val referenceText: String,
    val recognizedText: String,
    val wordErrors: APEditDistanceResult,
    val characterErrors: APEditDistanceResult,
    val diacriticsInsensitiveErrors: APEditDistanceResult,
    val expectedEntities: Int,
    val recognizedEntities: Int,
    val processingTimeMs: Long,
    val audioDurationSeconds: Double?,
    val estimatedCostEUR: Double?,
    val localProcessing: Boolean
)

data class APRomanianBenchmarkReport(
    val provider: String,
    val modelId: String,
    val completedTests: Int,
    val wordErrorRate: Double?,
    val characterErrorRate: Double?,
    val diacriticsInsensitiveWER: Double?,
    val entityRecognitionRate: Double?,
    val averageProcessingTimeMs: Double?,
    val realTimeFactor: Double?,
    val totalEstimatedCostEUR: Double?,
    val results: List<APRomanianVoiceResult>
)

class APRomanianVoiceBenchmark {
    private val locale = Locale.forLanguageTag("ro-RO")

    fun normalizeRomanian(
        text: String,
        preserveDiacritics: Boolean = true
    ): String {
        var normalized = Normalizer.normalize(text, Normalizer.Form.NFC)
        normalized = normalized
            .replace('ş', 'ș')
            .replace('Ş', 'Ș')
            .replace('ţ', 'ț')
            .replace('Ţ', 'Ț')
            .lowercase(locale)

        if (!preserveDiacritics) {
            normalized = Normalizer.normalize(normalized, Normalizer.Form.NFD)
                .replace(Regex("\\p{M}+"), "")
        }

        return normalized
            .replace(Regex("[^\\p{L}\\p{N}\\s]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun words(text: String): List<String> {
        return text.split(" ").filter { it.isNotBlank() }
    }

    private fun characters(text: String): List<String> {
        return text.codePoints()
            .toArray()
            .map { String(Character.toChars(it)) }
    }

    fun editDistance(
        reference: List<String>,
        hypothesis: List<String>
    ): APEditDistanceResult {
        val n = reference.size
        val m = hypothesis.size
        require(n <= 4096 && m <= 4096) {
            "Segment prea lung pentru benchmark"
        }

        val matrix = Array(n + 1) { IntArray(m + 1) }
        for (i in 0..n) {
            matrix[i][0] = i
        }
        for (j in 0..m) {
            matrix[0][j] = j
        }

        for (i in 1..n) {
            for (j in 1..m) {
                val substitutionCost =
                    if (reference[i - 1] == hypothesis[j - 1]) 0 else 1

                matrix[i][j] = minOf(
                    matrix[i - 1][j] + 1,
                    matrix[i][j - 1] + 1,
                    matrix[i - 1][j - 1] + substitutionCost
                )
            }
        }

        var i = n
        var j = m
        var substitutions = 0
        var deletions = 0
        var insertions = 0

        while (i > 0 || j > 0) {
            when {
                i > 0 && j > 0 &&
                    reference[i - 1] == hypothesis[j - 1] &&
                    matrix[i][j] == matrix[i - 1][j - 1] -> {
                    i--
                    j--
                }
                i > 0 && j > 0 && matrix[i][j] == matrix[i - 1][j - 1] + 1 -> {
                    substitutions++
                    i--
                    j--
                }
                i > 0 && matrix[i][j] == matrix[i - 1][j] + 1 -> {
                    deletions++
                    i--
                }
                else -> {
                    check(j > 0)
                    insertions++
                    j--
                }
            }
        }

        return APEditDistanceResult(
            substitutions = substitutions,
            deletions = deletions,
            insertions = insertions,
            referenceLength = n
        )
    }

    fun evaluate(
        testCase: APRomanianTestCase,
        recognizedText: String,
        provider: String,
        modelId: String,
        processingTimeMs: Long,
        estimatedCostEUR: Double?,
        localProcessing: Boolean
    ): APRomanianVoiceResult {
        require(processingTimeMs >= 0)
        require(estimatedCostEUR == null || (estimatedCostEUR.isFinite() && estimatedCostEUR >= 0))

        val reference = normalizeRomanian(testCase.referenceText)
        val hypothesis = normalizeRomanian(recognizedText)
        require(reference.isNotBlank())

        val wordErrors = editDistance(words(reference), words(hypothesis))
        val characterErrors = editDistance(characters(reference), characters(hypothesis))
        val insensitiveErrors = editDistance(
            words(normalizeRomanian(testCase.referenceText, preserveDiacritics = false)),
            words(normalizeRomanian(recognizedText, preserveDiacritics = false))
        )

        val entities = testCase.expectedEntities
            .map { normalizeRomanian(it) }
            .filter { it.isNotBlank() }
            .distinct()

        val recognizedEntities = entities.count { entity ->
            val pattern = Regex(
                "(?<![\\p{L}\\p{N}])" +
                    Regex.escape(entity) +
                    "(?![\\p{L}\\p{N}])"
            )
            pattern.containsMatchIn(hypothesis)
        }

        return APRomanianVoiceResult(
            testId = testCase.id,
            provider = provider,
            modelId = modelId,
            referenceText = testCase.referenceText,
            recognizedText = recognizedText,
            wordErrors = wordErrors,
            characterErrors = characterErrors,
            diacriticsInsensitiveErrors = insensitiveErrors,
            expectedEntities = entities.size,
            recognizedEntities = recognizedEntities,
            processingTimeMs = processingTimeMs,
            audioDurationSeconds = testCase.durationSeconds,
            estimatedCostEUR = estimatedCostEUR,
            localProcessing = localProcessing
        )
    }

    fun aggregate(results: List<APRomanianVoiceResult>): APRomanianBenchmarkReport {
        require(results.isNotEmpty())
        require(results.map { it.provider to it.modelId }.distinct().size == 1)
        require(results.map { it.testId }.distinct().size == results.size)

        fun ratio(numerator: Long, denominator: Long): Double? {
            return if (denominator > 0) {
                numerator.toDouble() / denominator
            } else {
                null
            }
        }

        val wordErrors = results.sumOf { it.wordErrors.totalErrors.toLong() }
        val referenceWords = results.sumOf { it.wordErrors.referenceLength.toLong() }
        val characterErrors = results.sumOf { it.characterErrors.totalErrors.toLong() }
        val referenceCharacters = results.sumOf { it.characterErrors.referenceLength.toLong() }
        val insensitiveErrors = results.sumOf { it.diacriticsInsensitiveErrors.totalErrors.toLong() }
        val insensitiveWords = results.sumOf { it.diacriticsInsensitiveErrors.referenceLength.toLong() }
        val expectedEntities = results.sumOf { it.expectedEntities.toLong() }
        val recognizedEntities = results.sumOf { it.recognizedEntities.toLong() }

        val timedResults = results.filter { (it.audioDurationSeconds ?: 0.0) > 0 }
        val audioSeconds = timedResults.sumOf { it.audioDurationSeconds ?: 0.0 }
        val processingSeconds = timedResults.sumOf { it.processingTimeMs } / 1000.0

        val totalCost = if (results.all { it.estimatedCostEUR != null }) {
            results.sumOf { it.estimatedCostEUR ?: 0.0 }
        } else {
            null
        }

        return APRomanianBenchmarkReport(
            provider = results.first().provider,
            modelId = results.first().modelId,
            completedTests = results.size,
            wordErrorRate = ratio(wordErrors, referenceWords),
            characterErrorRate = ratio(characterErrors, referenceCharacters),
            diacriticsInsensitiveWER = ratio(insensitiveErrors, insensitiveWords),
            entityRecognitionRate = ratio(recognizedEntities, expectedEntities),
            averageProcessingTimeMs = results.map { it.processingTimeMs }.average(),
            realTimeFactor = if (audioSeconds > 0) processingSeconds / audioSeconds else null,
            totalEstimatedCostEUR = totalCost,
            results = results.toList()
        )
    }
}
