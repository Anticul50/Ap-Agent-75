package com.accesspower.aura.accessibility

enum class APInteractionChannel {
    TOUCH,
    VOICE,
    KEYBOARD,
    SCREEN_READER,
    SWITCH_ACCESS,
    HAPTIC,
    VISUAL,
    AUDIO
}

data class APAccessibleAction(
    val id: String,
    val accessibleName: String?,
    val essential: Boolean,
    val sensitive: Boolean,
    val supportedChannels: Set<APInteractionChannel>,
    val verifiedChannels: Set<APInteractionChannel>,
    val accessibleConfirmation: Boolean?,
    val accessibleCancellation: Boolean?,
    val independentCompletion: Boolean?
)

data class APInteractionIssue(
    val actionId: String,
    val code: String,
    val description: String,
    val blocking: Boolean
)

class APAccessibleInteractionValidator {
    fun validate(action: APAccessibleAction): List<APInteractionIssue> {
        val issues = mutableListOf<APInteractionIssue>()
        val inputChannels = setOf(
            APInteractionChannel.TOUCH,
            APInteractionChannel.VOICE,
            APInteractionChannel.KEYBOARD,
            APInteractionChannel.SWITCH_ACCESS
        )

        val verifiedInputs = action.verifiedChannels
            .intersect(action.supportedChannels)
            .intersect(inputChannels)

        if (action.accessibleName.isNullOrBlank()) {
            issues.add(
                APInteractionIssue(
                    action.id,
                    "AURA-NAME-MISSING",
                    "Denumire accesibilă absentă",
                    action.essential
                )
            )
        }

        if (action.essential && verifiedInputs.isEmpty()) {
            issues.add(
                APInteractionIssue(
                    action.id,
                    "AURA-NO-VERIFIED-INPUT",
                    "Nicio modalitate de control verificată",
                    true
                )
            )
        }

        if (action.essential && verifiedInputs.size < 2) {
            issues.add(
                APInteractionIssue(
                    action.id,
                    "AURA-ALTERNATIVE-INPUT",
                    "Alternativă de control insuficient verificată",
                    true
                )
            )
        }

        if (action.sensitive && action.accessibleConfirmation != true) {
            issues.add(
                APInteractionIssue(
                    action.id,
                    "AURA-CONFIRMATION",
                    "Confirmarea accesibilă nu este verificată",
                    true
                )
            )
        }

        if (action.essential && action.accessibleCancellation != true) {
            issues.add(
                APInteractionIssue(
                    action.id,
                    "AURA-CANCELLATION",
                    "Anularea accesibilă nu este verificată",
                    true
                )
            )
        }

        if (action.essential && action.independentCompletion != true) {
            issues.add(
                APInteractionIssue(
                    action.id,
                    "AURA-AUTONOMY",
                    "Finalizarea independentă nu este demonstrată",
                    true
                )
            )
        }

        return issues
    }
}
