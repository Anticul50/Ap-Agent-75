package com.accesspower.aura.performance

import java.util.ArrayDeque
import java.util.IdentityHashMap

class APAudioBufferPool(
    private val bufferSize: Int = 512,
    private val maximumBuffers: Int = 32
) {
    private val available = ArrayDeque<FloatArray>()
    private val leased = IdentityHashMap<FloatArray, Boolean>()
    private var created = 0
    private var reused = 0L
    private var exhausted = 0L

    init {
        require(bufferSize > 0)
        require(maximumBuffers > 0)
    }

    @Synchronized
    fun acquire(): FloatArray? {
        val buffer =
            if (available.isNotEmpty()) {
                reused++
                available.removeFirst()
            } else if (created < maximumBuffers) {
                created++
                FloatArray(bufferSize)
            } else {
                exhausted++
                return null
            }

        leased[buffer] = true
        return buffer
    }

    @Synchronized
    fun release(buffer: FloatArray): Boolean {
        if (leased.remove(buffer) != true) {
            return false
        }

        // Elimină datele audio reziduale înainte de reutilizare.
        buffer.fill(0f)
        available.addLast(buffer)
        return true
    }

    @Synchronized
    fun trimIdleBuffers() {
        while (available.isNotEmpty()) {
            available.removeFirst().fill(0f)
            created--
        }
    }

    @Synchronized
    fun diagnostics(): Map<String, Any> {
        return mapOf(
            "bufferSize" to bufferSize,
            "maximumBuffers" to maximumBuffers,
            "allocatedBuffers" to created,
            "availableBuffers" to available.size,
            "leasedBuffers" to leased.size,
            "reusedBuffers" to reused,
            "exhaustionEvents" to exhausted,
            "allocatedPayloadBytes" to created.toLong() * bufferSize * Float.SIZE_BYTES
        )
    }
}
