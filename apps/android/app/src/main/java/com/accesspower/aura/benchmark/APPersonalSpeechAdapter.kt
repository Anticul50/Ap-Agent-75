package com.accesspower.aura.benchmark

import java.text.Normalizer
import java.util.Locale

data class APPersonalSpeechCorrection(
    val recognizedPhrase: String,
    val correctedPhrase: String,
    val confirmedOccurrences: Int,
    val userApproved: Boolean,
    val enabled: Boolean = true
)

data class APAdaptedTranscript(
    val originalText: String,
    val adaptedText: String,
    val appliedCorrections: List<APPersonalSpeechCorrection>
)

class APPersonalSpeechAdapter(
    private val minimumConfirmations: Int = 3
) {
    private val corrections = linkedMapOf<String, APPersonalSpeechCorrection>()
    private val locale = Locale.forLanguageTag("ro-RO")

    init {
        require(minimumConfirmations > 0)
    }

    private fun normalize(text: String): String {
        return Normalizer.normalize(text.trim(), Normalizer.Form.NFC)
            .lowercase(locale)
    }

    @Synchronized
    fun registerCorrection(correction: APPersonalSpeechCorrection) {
        require(correction.recognizedPhrase.isNotBlank())
        require(correction.correctedPhrase.isNotBlank())
        require(correction.confirmedOccurrences >= 0)
        corrections[normalize(correction.recognizedPhrase)] = correction
    }

    @Synchronized
    fun adapt(
        transcript: String,
        sensitiveCommand: Boolean = false
    ): APAdaptedTranscript {
        // Nu modifica automat comenzi financiare, permisiuni sau alte instrucțiuni sensibile.
        if (sensitiveCommand) {
            return APAdaptedTranscript(
                originalText = transcript,
                adaptedText = transcript,
                appliedCorrections = emptyList()
            )
        }

        val eligible = corrections.values
            .filter {
                it.enabled &&
                    it.userApproved &&
                    it.confirmedOccurrences >= minimumConfirmations
            }
            .sortedByDescending { it.recognizedPhrase.length }

        if (eligible.isEmpty()) {
            return APAdaptedTranscript(
                originalText = transcript,
                adaptedText = transcript,
                appliedCorrections = emptyList()
            )
        }

        val byPhrase = eligible.associateBy { normalize(it.recognizedPhrase) }
        val alternatives = eligible.joinToString("|") {
            Regex.escape(it.recognizedPhrase.trim())
        }
        val pattern = Regex(
            "(?<![\\p{L}\\p{N}])(?:$alternatives)(?![\\p{L}\\p{N}])",
            RegexOption.IGNORE_CASE
        )

        val applied = mutableListOf<APPersonalSpeechCorrection>()
        // O singură trecere: corecțiile nu declanșează alte corecții în cascadă.
        val adapted = pattern.replace(transcript) { match ->
            val correction = byPhrase[normalize(match.value)]
            if (correction != null) {
                applied.add(correction)
                correction.correctedPhrase
            } else {
                match.value
            }
        }

        return APAdaptedTranscript(
            originalText = transcript,
            adaptedText = adapted,
            appliedCorrections = applied.distinct()
        )
    }

    @Synchronized
    fun removeCorrection(phrase: String) {
        corrections.remove(normalize(phrase))
    }

    @Synchronized
    fun clear() {
        corrections.clear()
    }
}
