export interface PrivacyConfig {
  enabled: boolean;
  maskCardsAndIban: boolean;
  maskCnp: boolean;
  maskSecretsAndTokens: boolean;
  maskContacts: boolean;
  customBlockedTerms: string[];
}

export interface PrivacyResult {
  sanitizedText: string;
  redactedCount: number;
  redactedTypes: string[];
}

export const DEFAULT_PRIVACY_CONFIG: PrivacyConfig = {
  enabled: true,
  maskCardsAndIban: true,
  maskCnp: true,
  maskSecretsAndTokens: true,
  maskContacts: false,
  customBlockedTerms: [],
};

export function sanitizeForAi(
  input: string,
  config: PrivacyConfig = DEFAULT_PRIVACY_CONFIG
): PrivacyResult {
  if (!config.enabled || !input) {
    return { sanitizedText: input, redactedCount: 0, redactedTypes: [] };
  }

  let text = input;
  let redactedCount = 0;
  const types = new Set<string>();

  const replacePattern = (regex: RegExp, label: string, typeName: string) => {
    text = text.replace(regex, () => {
      redactedCount += 1;
      types.add(typeName);
      return `[${label}]`;
    });
  };

  if (config.maskSecretsAndTokens) {
    replacePattern(/\b(gsk_[0-9A-Za-z\-_]{8,}|AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{16,}|ghp_[0-9A-Za-z]{20,}|ya29\.[0-9A-Za-z\-_]+)\b/g, "TOKEN_PROTEJAT", "Token/Cheie API");
    replacePattern(/(parola|password|pin|cod secret)\s*[:=]\s*[^\s,;]+/gi, "$1: [CONFIDENȚIAL]", "Parolă/PIN");
    replacePattern(/\b(?:cod|otp|cod\s+de\s+(?:confirmare|acces|verificare|securitate))\b[^0-9]{0,20}(\d{4,8})\b/gi, "OTP_PROTEJAT", "Cod OTP");
  }

  if (config.maskCardsAndIban) {
    replacePattern(/\bRO\d{2}[A-Z]{4}[0-9A-Z]{16}\b/gi, "IBAN_PROTEJAT", "IBAN");
    text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, (match: string) => {
      const digits = match.replace(/\D/g, "");
      if (digits.length >= 13 && digits.length <= 19) {
        redactedCount += 1;
        types.add("Card bancar");
        return "[CARD_PROTEJAT]";
      }
      return match;
    });
  }

  if (config.maskCnp) {
    replacePattern(/\b[1-8]\d{12}\b/g, "CNP_PROTEJAT", "CNP");
  }

  if (config.maskContacts) {
    replacePattern(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "EMAIL_PROTEJAT", "Email");
    replacePattern(/\b(?:\+40|0)7\d{8}\b/g, "TELEFON_PROTEJAT", "Telefon");
  }

  for (const term of config.customBlockedTerms) {
    const trimmed = term.trim();
    if (!trimmed) continue;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    replacePattern(new RegExp(escaped, "gi"), "TERMEN_PROTEJAT", "Termen personalizat");
  }

  return {
    sanitizedText: text,
    redactedCount,
    redactedTypes: Array.from(types),
  };
}
