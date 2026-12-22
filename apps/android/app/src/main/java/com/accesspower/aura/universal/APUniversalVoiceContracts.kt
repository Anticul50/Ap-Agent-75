package com.accesspower.aura.universal

enum class APUniversalLayer {
    PROVIDER,
    MODEL,
    CAPABILITY,
    PROTOCOL,
    RUNTIME,
    EXECUTION,
    GOVERNANCE
}

enum class APAudioEncoding {
    PCM16,
    PCM_FLOAT,
    WAV,
    OPUS,
    FLAC
}

enum class APUniversalProtocol {
    REST,
    HTTP_STREAMING,
    WEBSOCKET,
    WEBRTC,
    SSE,
    GRPC,
    OPENAI_COMPATIBLE,
    MCP,
    A2A,
    JNI,
    ONNX_RUNTIME,
    LITERT,
    GGUF_RUNTIME,
    PYTHON_RUNTIME,
    CUSTOM
}

enum class APUniversalSessionState {
    IDLE,
    AUTHORIZING,
    CONNECTING,
    ACTIVE,
    INTERRUPTING,
    RECOVERING,
    CLOSING,
    CLOSED
}

data class APUniversalCapabilityContract(
    val contractVersion: String = "2.0.0",
    val providerId: String,
    val modelId: String,
    val nativeSpeechToSpeech: Boolean,
    val speechToText: Boolean,
    val textToSpeech: Boolean,
    val streaming: Boolean,
    val fullDuplex: Boolean,
    val bargeIn: Boolean,
    val contextManagement: Boolean,
    val toolCalling: Boolean,
    val supportedLanguages: Set<String>,
    val supportedEncodings: Set<APAudioEncoding>,
    val maxReportedLatencyMs: Int?,
    val knownUnitCostMicroEur: Long?,
    val freeTierAvailable: Boolean
)

data class APCapabilityRequirement(
    val requiredLanguage: String = "ro-RO",
    val requireStreaming: Boolean = false,
    val requireFullDuplex: Boolean = false,
    val requireBargeIn: Boolean = false,
    val requireToolCalling: Boolean = false,
    val requiredEncoding: APAudioEncoding = APAudioEncoding.PCM16,
    val maxAcceptableLatencyMs: Int? = null,
    val authorizedBudgetMicroEur: Long = 0L
)

data class APCapabilityNegotiationResult(
    val compatible: Boolean,
    val negotiatedFeatures: Set<String>,
    val incompatibilities: List<String>
)

/**
 * Modul 028 (§06 Capability Negotiator):
 * Nu activează funcționalități incompatibile și nu simulează capabilități inexistente.
 */
object APCapabilityNegotiator {
    fun negotiate(
        contract: APUniversalCapabilityContract,
        requirement: APCapabilityRequirement
    ): APCapabilityNegotiationResult {
        val issues = mutableListOf<String>()
        val active = linkedSetOf<String>()

        val langSupported = contract.supportedLanguages.any {
            it.equals(requirement.requiredLanguage, ignoreCase = true) ||
                it.equals(requirement.requiredLanguage.substringBefore("-"), ignoreCase = true)
        }
        if (!langSupported) {
            issues += "Limba ${requirement.requiredLanguage} nu este declarată de ${contract.providerId}/${contract.modelId}."
        } else {
            active += "language:${requirement.requiredLanguage}"
        }

        if (!contract.supportedEncodings.contains(requirement.requiredEncoding)) {
            issues += "Formatul audio ${requirement.requiredEncoding} nu este suportat."
        } else {
            active += "audio:${requirement.requiredEncoding}"
        }

        if (requirement.requireStreaming && !contract.streaming) {
            issues += "Streaming audio indisponibil."
        } else if (contract.streaming) {
            active += "streaming"
        }

        if (requirement.requireFullDuplex && !contract.fullDuplex) {
            issues += "Full duplex indisponibil."
        } else if (contract.fullDuplex) {
            active += "full_duplex"
        }

        if (requirement.requireBargeIn && !contract.bargeIn) {
            issues += "Barge-in indisponibil."
        } else if (contract.bargeIn) {
            active += "barge_in"
        }

        if (requirement.requireToolCalling && !contract.toolCalling) {
            issues += "Tool calling indisponibil."
        } else if (contract.toolCalling) {
            active += "tool_calling"
        }

        if (requirement.maxAcceptableLatencyMs != null &&
            contract.maxReportedLatencyMs != null &&
            contract.maxReportedLatencyMs > requirement.maxAcceptableLatencyMs
        ) {
            issues += "Latența declarată (${contract.maxReportedLatencyMs} ms) depășește pragul (${requirement.maxAcceptableLatencyMs} ms)."
        }

        // Blochează operațiunile cu cost necunoscut când bugetul autorizat este zero și nu există free tier.
        if (requirement.authorizedBudgetMicroEur == 0L && !contract.freeTierAvailable) {
            val unitCost = contract.knownUnitCostMicroEur
            if (unitCost == null || unitCost > 0L) {
                issues += "Cost necunoscut sau > 0 EUR cu buget autorizat 0 EUR."
            }
        }

        return APCapabilityNegotiationResult(
            compatible = issues.isEmpty(),
            negotiatedFeatures = if (issues.isEmpty()) active else emptySet(),
            incompatibilities = issues
        )
    }
}

/**
 * Modul 028 (§07 Universal Audio Contract):
 * Cadru audio interoperabil cu limitare strictă de memorie (backpressure).
 */
data class APUniversalAudioFrame(
    val encoding: APAudioEncoding,
    val sampleRateHz: Int,
    val channels: Int,
    val frameSizeSamples: Int,
    val timestampMs: Long,
    val sequenceNumber: Long,
    val sessionId: String,
    val generationId: Long,
    val payloadBytes: ByteArray
)

class APBoundedAudioBuffer(
    private val maxBufferedBytes: Int = 512 * 1024
) {
    private val queue = ArrayDeque<APUniversalAudioFrame>()
    private var bufferedBytes = 0

    init {
        require(maxBufferedBytes > 0) { "maxBufferedBytes trebuie sa fie > 0" }
    }

    @Synchronized
    fun enqueue(frame: APUniversalAudioFrame): Boolean {
        val frameBytes = frame.payloadBytes.size
        if (frameBytes > maxBufferedBytes) return false
        while (bufferedBytes + frameBytes > maxBufferedBytes && queue.isNotEmpty()) {
            val dropped = queue.removeFirst()
            bufferedBytes -= dropped.payloadBytes.size
        }
        queue.addLast(frame)
        bufferedBytes += frameBytes
        return true
    }

    @Synchronized
    fun dequeue(): APUniversalAudioFrame? {
        val frame = queue.removeFirstOrNull() ?: return null
        bufferedBytes -= frame.payloadBytes.size
        return frame
    }

    @Synchronized
    fun cancelGeneration(sessionId: String, generationId: Long): Int {
        var removed = 0
        val iter = queue.iterator()
        while (iter.hasNext()) {
            val item = iter.next()
            if (item.sessionId == sessionId && item.generationId == generationId) {
                bufferedBytes -= item.payloadBytes.size
                iter.remove()
                removed += 1
            }
        }
        return removed
    }

    @Synchronized
    fun currentBufferedBytes(): Int = bufferedBytes

    @Synchronized
    fun clear() {
        queue.clear()
        bufferedBytes = 0
    }
}
