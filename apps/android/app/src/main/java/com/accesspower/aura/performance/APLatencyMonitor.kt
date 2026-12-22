package com.accesspower.aura.performance

import java.util.ArrayDeque
import kotlin.math.ceil

enum class APLatencyStage {
    AUDIO_CAPTURE,
    SPEECH_DENOISING,
    VOICE_ACTIVITY_DETECTION,
    SPEECH_RECOGNITION,
    INTELLIGENCE_FIRST_TOKEN,
    INTELLIGENCE_COMPLETION,
    SPEECH_SYNTHESIS,
    AUDIO_PLAYBACK_START,
    BARGE_IN,
    END_TO_END
}

data class APLatencyStatistics(
    val stage: APLatencyStage,
    val samples: Int,
    val averageMs: Double,
    val p50Ms: Long,
    val p95Ms: Long,
    val maximumMs: Long
)

class APLatencyMonitor(
    private val maximumSamplesPerStage: Int = 256
) {
    private val samples = mutableMapOf<APLatencyStage, ArrayDeque<Long>>()

    init {
        require(maximumSamplesPerStage > 0)
    }

    fun begin(): Long = System.nanoTime()

    fun end(stage: APLatencyStage, startedAtNs: Long): Long {
        val elapsedMs = (System.nanoTime() - startedAtNs) / 1000000
        record(stage, elapsedMs.coerceAtLeast(0))
        return elapsedMs
    }

    @Synchronized
    fun record(stage: APLatencyStage, durationMs: Long) {
        require(durationMs >= 0)
        val queue = samples.getOrPut(stage) { ArrayDeque() }
        if (queue.size >= maximumSamplesPerStage) {
            queue.removeFirst()
        }
        queue.addLast(durationMs)
    }

    @Synchronized
    fun statistics(): List<APLatencyStatistics> {
        return samples.mapNotNull { (stage, values) ->
            val sorted = values.sorted()
            if (sorted.isEmpty()) {
                return@mapNotNull null
            }

            fun percentile(p: Double): Long {
                val index = (ceil(sorted.size * p).toInt() - 1).coerceIn(0, sorted.lastIndex)
                return sorted[index]
            }

            APLatencyStatistics(
                stage = stage,
                samples = sorted.size,
                averageMs = sorted.average(),
                p50Ms = percentile(0.50),
                p95Ms = percentile(0.95),
                maximumMs = sorted.last()
            )
        }
    }

    @Synchronized
    fun reset() {
        samples.clear()
    }
}
