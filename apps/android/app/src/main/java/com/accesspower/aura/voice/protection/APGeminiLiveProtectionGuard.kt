package com.accesspower.aura.voice.protection

/**
 * Modul 028 — P0 Mandatory Existing Voice Infrastructure Protection
 * Directivă prioritară de non-regresie și protejare a infrastructurii Gemini Live existente.
 *
 * Principii invariante:
 * - PROTECT FIRST. EXTEND SECOND. VALIDATE CONTINUOUSLY. NEVER BREAK EXISTING FUNCTIONALITY.
 * - Furnizorul implicit rămâne `gemini-live-existing` până la selecția explicită a utilizatorului.
 * - Adăugarea de furnizori opționali nu modifică niciodată furnizorul implicit și nu activează facturare.
 * - Revenirea la `gemini-live-existing` este întotdeauna disponibilă.
 */
data class APVoiceProviderDescriptor(
    val id: String,
    val displayName: String,
    val protectedBaseline: Boolean,
    val optionalExtension: Boolean,
    val requiresExplicitUserSelection: Boolean,
    val preservesExistingFreeAccess: Boolean
)

data class APProviderSwitchDecision(
    val allowed: Boolean,
    val activeProviderId: String,
    val reason: String
)

class APGeminiLiveProtectionGuard(
    private val protectedBaselineFiles: Set<String>
) {
    companion object {
        const val DEFAULT_PROTECTED_PROVIDER_ID = "gemini-live-existing"
    }

    private val providers = linkedMapOf(
        DEFAULT_PROTECTED_PROVIDER_ID to APVoiceProviderDescriptor(
            id = DEFAULT_PROTECTED_PROVIDER_ID,
            displayName = "Gemini Live (Infrastructură existentă protejată)",
            protectedBaseline = true,
            optionalExtension = false,
            requiresExplicitUserSelection = false,
            preservesExistingFreeAccess = true
        )
    )

    @Volatile
    private var activeProviderId: String = DEFAULT_PROTECTED_PROVIDER_ID

    fun activeProvider(): String = activeProviderId

    fun defaultProvider(): String = DEFAULT_PROTECTED_PROVIDER_ID

    fun isProtectedBaselineFile(relativePath: String): Boolean {
        return protectedBaselineFiles.contains(relativePath.replace('\\', '/'))
    }

    fun allowAutomatedModification(relativePath: String, explicitUserAuthorization: Boolean): Boolean {
        if (!isProtectedBaselineFile(relativePath)) return true
        return explicitUserAuthorization
    }

    /**
     * Înregistrează un furnizor opțional prin extensie aditivă fără a schimba furnizorul implicit.
     */
    @Synchronized
    fun registerOptionalProvider(descriptor: APVoiceProviderDescriptor): Boolean {
        if (descriptor.id == DEFAULT_PROTECTED_PROVIDER_ID || !descriptor.optionalExtension) {
            return false
        }
        providers[descriptor.id] = descriptor.copy(
            protectedBaseline = false,
            optionalExtension = true,
            requiresExplicitUserSelection = true
        )
        return true
    }

    @Synchronized
    fun selectProvider(
        providerId: String,
        explicitUserAction: Boolean,
        costGuardApproved: Boolean
    ): APProviderSwitchDecision {
        val target = providers[providerId]
            ?: return APProviderSwitchDecision(
                allowed = false,
                activeProviderId = activeProviderId,
                reason = "Furnizorul '$providerId' nu este înregistrat."
            )

        if (target.id == DEFAULT_PROTECTED_PROVIDER_ID) {
            activeProviderId = DEFAULT_PROTECTED_PROVIDER_ID
            return APProviderSwitchDecision(
                allowed = true,
                activeProviderId = activeProviderId,
                reason = "Revenire la infrastructura protejată Gemini Live existentă."
            )
        }

        if (!explicitUserAction) {
            return APProviderSwitchDecision(
                allowed = false,
                activeProviderId = activeProviderId,
                reason = "Activarea automată a furnizorului '$providerId' este interzisă de directiva P0."
            )
        }

        if (!costGuardApproved) {
            return APProviderSwitchDecision(
                allowed = false,
                activeProviderId = activeProviderId,
                reason = "Furnizorul opțional '$providerId' necesită aprobare AP Cost Guard."
            )
        }

        activeProviderId = target.id
        return APProviderSwitchDecision(
            allowed = true,
            activeProviderId = activeProviderId,
            reason = "Furnizor opțional '$providerId' selectat explicit de utilizator."
        )
    }

    @Synchronized
    fun revertToProtectedGeminiLive(): APProviderSwitchDecision {
        activeProviderId = DEFAULT_PROTECTED_PROVIDER_ID
        return APProviderSwitchDecision(
            allowed = true,
            activeProviderId = activeProviderId,
            reason = "Revenire imediată la Gemini Live existent."
        )
    }

    fun handleFreeQuotaNotice(providerNotice: String): String {
        // Nu migrează niciodată automat către un serviciu plătit.
        return "Notificare acces gratuit Gemini Live: $providerNotice. Nu s-a efectuat nicio migrare automată către un serviciu plătit."
    }

    fun listProviders(): List<APVoiceProviderDescriptor> = providers.values.toList()
}
