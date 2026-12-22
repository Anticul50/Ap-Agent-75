package com.accesspower.aura.accessibility

import kotlin.math.pow

data class APTouchTarget(
    val componentId: String,
    val widthDp: Float,
    val heightDp: Float,
    val interactive: Boolean
)

data class APContrastEvaluation(
    val ratio: Double,
    val requiredRatio: Double,
    val passed: Boolean
)

class APAccessibilityGeometryValidator(
    private val minimumTouchTargetDp: Float = 48f
) {
    init {
        require(minimumTouchTargetDp > 0)
    }

    fun validateTouchTarget(target: APTouchTarget): Boolean {
        if (!target.interactive) {
            return true
        }
        return target.widthDp >= minimumTouchTargetDp &&
            target.heightDp >= minimumTouchTargetDp
    }

    private fun linearize(channel: Double): Double {
        return if (channel <= 0.04045) {
            channel / 12.92
        } else {
            ((channel + 0.055) / 1.055).pow(2.4)
        }
    }

    private fun luminance(color: Int): Double {
        require(((color ushr 24) and 255) == 255) {
            "Culoarea trebuie compusă pe fundalul real"
        }

        val red = ((color shr 16) and 255) / 255.0
        val green = ((color shr 8) and 255) / 255.0
        val blue = (color and 255) / 255.0

        return 0.2126 * linearize(red) +
            0.7152 * linearize(green) +
            0.0722 * linearize(blue)
    }

    fun evaluateContrast(
        foreground: Int,
        background: Int,
        largeText: Boolean = false
    ): APContrastEvaluation {
        val first = luminance(foreground)
        val second = luminance(background)
        val ratio = (maxOf(first, second) + 0.05) / (minOf(first, second) + 0.05)
        val required = if (largeText) 3.0 else 4.5

        return APContrastEvaluation(
            ratio = ratio,
            requiredRatio = required,
            passed = ratio >= required
        )
    }
}
