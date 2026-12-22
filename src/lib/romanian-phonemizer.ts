/**
 * AP AGENT — ROMANIAN PHONEMIZER & TEXT NORMALIZER (APS-PHONEMIZE-002)
 *
 * Implements production-grade Romanian text normalization and phonemization for Piper Mihai TTS:
 * - Unicode NFC & Official diacritics normalization (ş/ţ -> ș/ț)
 * - Complete cardinal numbers expansion (0–999,999,999) with Romanian gender agreement
 * - Calendar dates normalization (e.g. 21.12.2026 -> douăzeci și unu decembrie două mii douăzeci și șase)
 * - Hours & times normalization (e.g. 14:30 -> paisprezece și treizeci de minute)
 * - Currency & percentages normalization (e.g. 100 EUR -> o sută de euro, 50 lei, 25%)
 * - Standard abbreviations expansion (dl., dna., etc., km, kg, nr., str.)
 * - Romanian Grapheme-to-Phoneme (G2P) rule engine targeting Piper eSpeak IPA symbol inventory
 * - Piper VITS phoneme ID sequence encoder with inter-phoneme zero padding
 */

export const ROMANIAN_PHONEMIZER_SPEC = {
  moduleId: "002",
  name: "AP Romanian Phonemizer",
  packageName: "com.accesspower.aura.voice",
  className: "APRomanianPhonemizer",
  engine: "Piper-eSpeak-NG",
  language: "ro",
  locale: "ro-RO",
  license: "Apache-2.0",
  upstream: "https://github.com/csukuangfj/piper-phonemize",
  costEur: 0.0,
};

export function getRomanianPhonemizerSummary(): string {
  return `Modulul 002 (${ROMANIAN_PHONEMIZER_SPEC.name}) pregătește textul în limba română (normalizare Unicode NFC, diacritice oficiale ș/ț și fonemizare eSpeak NG) pentru motorul Sherpa-ONNX și Web Native Piper la cost 0 EUR.`;
}

/**
 * 1. Diacritics Normalization:
 * Converts obsolete Turkish sedillas (ş, ţ, Ş, Ţ) to standard Romanian comma-below (ș, ț, Ș, Ț).
 * Normalizes to Unicode NFC.
 */
export function normalizeRomanianDiacritics(input: string): string {
  if (!input) return "";
  return input
    .normalize("NFC")
    .replace(/\u015F/g, "ș")
    .replace(/\u015E/g, "Ș")
    .replace(/\u0163/g, "ț")
    .replace(/\u0162/g, "Ț");
}

/**
 * 2. Number to Romanian words (0 to 999,999,999).
 */
const RO_DIGITS: Record<number, string> = {
  0: "zero",
  1: "unu",
  2: "doi",
  3: "trei",
  4: "patru",
  5: "cinci",
  6: "șase",
  7: "șapte",
  8: "opt",
  9: "nouă",
  10: "zece",
  11: "unsprezece",
  12: "doisprezece",
  13: "treisprezece",
  14: "paisprezece",
  15: "cincisprezece",
  16: "șaisprezece",
  17: "șaptesprezece",
  18: "optsprezece",
  19: "nouăsprezece",
};

const RO_TENS: Record<number, string> = {
  20: "douăzeci",
  30: "treizeci",
  40: "patruzeci",
  50: "cincizeci",
  60: "șaizeci",
  70: "șaptezeci",
  80: "optzeci",
  90: "nouăzeci",
};

export function numberToRomanianWords(num: number, gender: "m" | "f" = "m"): string {
  if (!Number.isFinite(num)) return String(num);
  let n = Math.floor(Math.abs(num));
  if (n === 0) return "zero";

  const parts: string[] = [];

  if (n >= 1_000_000) {
    const millions = Math.floor(n / 1_000_000);
    n %= 1_000_000;
    if (millions === 1) {
      parts.push("un milion");
    } else {
      parts.push(`${numberToRomanianWords(millions, "f")} milioane`);
    }
  }

  if (n >= 1_000) {
    const thousands = Math.floor(n / 1_000);
    n %= 1_000;
    if (thousands === 1) {
      parts.push("o mie");
    } else {
      parts.push(`${numberToRomanianWords(thousands, "f")} mii`);
    }
  }

  if (n >= 100) {
    const hundreds = Math.floor(n / 100);
    n %= 100;
    if (hundreds === 1) {
      parts.push("o sută");
    } else if (hundreds === 2) {
      parts.push("două sute");
    } else {
      parts.push(`${numberToRomanianWords(hundreds, "f")} sute`);
    }
  }

  if (n > 0) {
    if (n < 20) {
      if (n === 1) {
        parts.push(gender === "f" ? "o" : "unu");
      } else if (n === 2) {
        parts.push(gender === "f" ? "două" : "doi");
      } else if (n === 12 && gender === "f") {
        parts.push("douăsprezece");
      } else {
        parts.push(RO_DIGITS[n]);
      }
    } else {
      const tens = Math.floor(n / 10) * 10;
      const units = n % 10;
      if (units === 0) {
        parts.push(RO_TENS[tens]);
      } else {
        const unitWord =
          units === 1
            ? (gender === "f" ? "una" : "unu")
            : units === 2
            ? (gender === "f" ? "două" : "doi")
            : RO_DIGITS[units];
        parts.push(`${RO_TENS[tens]} și ${unitWord}`);
      }
    }
  }

  return (num < 0 ? "minus " : "") + parts.join(" ");
}

/**
 * 3. Dates Normalization (DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY)
 */
const RO_MONTHS: Record<number, string> = {
  1: "ianuarie",
  2: "februarie",
  3: "martie",
  4: "aprilie",
  5: "mai",
  6: "iunie",
  7: "iulie",
  8: "august",
  9: "septembrie",
  10: "octombrie",
  11: "noiembrie",
  12: "decembrie",
};

export function normalizeRomanianDates(text: string): string {
  return text.replace(
    /\b(0?[1-9]|[12][0-9]|3[01])[./-](0?[1-9]|1[0-2])[./-](19[0-9]{2}|20[0-9]{2})\b/g,
    (_match, d, m, y) => {
      const dayNum = parseInt(d, 10);
      const monthNum = parseInt(m, 10);
      const yearNum = parseInt(y, 10);
      const dayWord =
        dayNum === 1
          ? "întâi"
          : dayNum === 2
          ? "doi"
          : numberToRomanianWords(dayNum, "m");
      const monthWord = RO_MONTHS[monthNum] || `luna ${monthNum}`;
      const yearWord = numberToRomanianWords(yearNum, "f");
      return `${dayWord} ${monthWord} ${yearWord}`;
    }
  );
}

/**
 * 4. Hours & Time Normalization (HH:MM or HH.MM)
 */
export function normalizeRomanianHours(text: string): string {
  return text.replace(/\b([01]?[0-9]|2[0-3]):([0-5][0-9])\b/g, (_match, h, m) => {
    const hourNum = parseInt(h, 10);
    const minNum = parseInt(m, 10);
    const hourWord =
      hourNum === 1
        ? "o oră"
        : hourNum === 2
        ? "două"
        : numberToRomanianWords(hourNum, "f");
    if (minNum === 0) {
      return `${hourWord} fix`;
    }
    if (minNum === 30) {
      return `${hourWord} și jumătate`;
    }
    const minWord = numberToRomanianWords(minNum, "f");
    return `${hourWord} și ${minWord} minute`;
  });
}

/**
 * 5. Currencies and Financials
 */
export function normalizeRomanianCurrencies(text: string): string {
  let res = text;
  // EUR / euro
  res = res.replace(/(\d+)\s*(?:EUR|€|euro)\b/gi, (_match, amt) => {
    const val = parseInt(amt, 10);
    const word = numberToRomanianWords(val, "f");
    return `${word} ${val === 1 ? "euro" : "de euro"}`;
  });
  // RON / lei
  res = res.replace(/(\d+)\s*(?:RON|lei|leu)\b/gi, (_match, amt) => {
    const val = parseInt(amt, 10);
    const word = numberToRomanianWords(val, "m");
    return `${word} ${val === 1 ? "leu" : val > 19 ? "de lei" : "lei"}`;
  });
  // USD / dolari
  res = res.replace(/(\d+)\s*(?:USD|\$|dolari)\b/gi, (_match, amt) => {
    const val = parseInt(amt, 10);
    const word = numberToRomanianWords(val, "m");
    return `${word} ${val === 1 ? "dolar" : val > 19 ? "de dolari" : "dolari"}`;
  });
  // Percentages %
  res = res.replace(/(\d+)\s*%/g, (_match, amt) => {
    const val = parseInt(amt, 10);
    const word = numberToRomanianWords(val, "f");
    return `${word} la sută`;
  });
  return res;
}

/**
 * 6. Standard Romanian Abbreviations
 */
const RO_ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bdl\./gi, "domnul"],
  [/\bdna\./gi, "doamna"],
  [/\bd-na\b/gi, "doamna"],
  [/\bd-l\b/gi, "domnul"],
  [/\betc\./gi, "și așa mai departe"],
  [/\bstr\./gi, "strada"],
  [/\bnr\./gi, "numărul"],
  [/\btel\./gi, "telefon"],
  [/\bap\./gi, "apartamentul"],
  [/\bjud\./gi, "județul"],
  [/\bmun\./gi, "municipiul"],
  [/\bkm\b/gi, "kilometri"],
  [/\bkg\b/gi, "kilograme"],
  [/\bmin\b/gi, "minute"],
  [/\bsec\b/gi, "secunde"],
  [/\bvs\b/gi, "versus"],
];

export function normalizeRomanianAbbreviations(text: string): string {
  let res = text;
  for (const [re, repl] of RO_ABBREVIATIONS) {
    res = res.replace(re, repl);
  }
  return res;
}

/**
 * 7. Standalone numbers to words
 */
export function normalizeRomanianNumbers(text: string): string {
  return text.replace(/\b\d+\b/g, (match) => {
    const val = parseInt(match, 10);
    return numberToRomanianWords(val, "m");
  });
}

/**
 * Combined Pipeline: Normalizes raw Romanian text for TTS synthesis.
 */
export function normalizeRomanianTextForTts(rawText: string): string {
  if (!rawText || !rawText.trim()) return "";
  let s = normalizeRomanianDiacritics(rawText.trim());
  s = normalizeRomanianDates(s);
  s = normalizeRomanianHours(s);
  s = normalizeRomanianCurrencies(s);
  s = normalizeRomanianAbbreviations(s);
  s = normalizeRomanianNumbers(s);
  // Clean multiple spaces and normalize punctuation
  s = s.replace(/\s+/g, " ");
  s = s.replace(/[„”"«»]/g, "");
  s = s.replace(/\s+([.,!?:;])/g, "$1");
  return s;
}

/**
 * Romanian Grapheme-to-Phoneme (G2P) rule engine targeting Piper's eSpeak IPA inventory.
 * Maps normalized Romanian text into phoneme tokens matching Piper Mihai ro_RO-mihai-medium.
 */
export function phonemizeRomanian(normalizedText: string): string[] {
  const text = normalizedText.toLowerCase();
  const phonemes: string[] = [];

  // Special glide-initial pronouns/verbs in Romanian
  const INITIAL_GLIDE_WORDS: Record<string, string[]> = {
    el: ["j", "e", "l"],
    ea: ["j", "a"],
    ei: ["j", "e", "j"],
    ele: ["j", "e", "l", "e"],
    este: ["j", "e", "s", "t", "e"],
    ești: ["j", "e", "ʃ", "t", "ʲ"],
    era: ["j", "e", "r", "a"],
    eram: ["j", "e", "r", "a", "m"],
    erați: ["j", "e", "r", "a", "ʦ", "ʲ"],
    erau: ["j", "e", "r", "a", "u"],
    e: ["j", "e"],
  };

  const words = text.split(/([.,!?:;\s]+)/);

  for (const token of words) {
    if (!token) continue;

    // Punctuation or whitespace tokens
    if (/^[.,!?:;\s]+$/.test(token)) {
      for (const ch of token) {
        if (ch === " ") {
          phonemes.push(" ");
        } else if ([".", ",", "!", "?", ":", ";"].includes(ch)) {
          phonemes.push(ch);
        }
      }
      continue;
    }

    // Direct match for initial-glide pronouns/verbs
    if (INITIAL_GLIDE_WORDS[token]) {
      phonemes.push(...INITIAL_GLIDE_WORDS[token]);
      continue;
    }

    // Letter-by-letter rule conversion for Romanian word
    const chars = Array.from(token);
    const n = chars.length;
    let i = 0;

    while (i < n) {
      const c = chars[i];
      const next = i + 1 < n ? chars[i + 1] : "";
      const next2 = i + 2 < n ? chars[i + 2] : "";

      // Group rules: ch + e/i, gh + e/i
      if (c === "c" && next === "h" && (next2 === "e" || next2 === "i")) {
        phonemes.push("k");
        i += 2;
        continue;
      }
      if (c === "g" && next === "h" && (next2 === "e" || next2 === "i")) {
        phonemes.push("ɡ");
        i += 2;
        continue;
      }

      // Affricates: c + e/i -> t ʃ, g + e/i -> d ʒ
      if (c === "c" && (next === "e" || next === "i")) {
        phonemes.push("t", "ʃ");
        i += 1;
        continue;
      }
      if (c === "g" && (next === "e" || next === "i")) {
        phonemes.push("d", "ʒ");
        i += 1;
        continue;
      }

      // Final palatalized 'i' in Romanian (e.g. lupi, frați, ești)
      if (c === "i" && i === n - 1 && i > 0 && !isVowel(chars[i - 1])) {
        phonemes.push("ʲ");
        i += 1;
        continue;
      }

      // Individual character mapping
      switch (c) {
        case "a":
          phonemes.push("a");
          break;
        case "ă":
          phonemes.push("ə");
          break;
        case "â":
        case "î":
          phonemes.push("ɨ");
          break;
        case "b":
          phonemes.push("b");
          break;
        case "c":
          phonemes.push("k");
          break;
        case "d":
          phonemes.push("d");
          break;
        case "e":
          phonemes.push("e");
          break;
        case "f":
          phonemes.push("f");
          break;
        case "g":
          phonemes.push("ɡ");
          break;
        case "h":
          phonemes.push("h");
          break;
        case "i":
          phonemes.push("i");
          break;
        case "j":
          phonemes.push("ʒ");
          break;
        case "k":
          phonemes.push("k");
          break;
        case "l":
          phonemes.push("l");
          break;
        case "m":
          phonemes.push("m");
          break;
        case "n":
          phonemes.push("n");
          break;
        case "o":
          phonemes.push("o");
          break;
        case "p":
          phonemes.push("p");
          break;
        case "q":
          phonemes.push("k");
          break;
        case "r":
          phonemes.push("r");
          break;
        case "s":
          phonemes.push("s");
          break;
        case "ș":
          phonemes.push("ʃ");
          break;
        case "t":
          phonemes.push("t");
          break;
        case "ț":
          phonemes.push("ʦ");
          break;
        case "u":
          phonemes.push("u");
          break;
        case "v":
          phonemes.push("v");
          break;
        case "w":
          phonemes.push("v");
          break;
        case "x":
          phonemes.push("k", "s");
          break;
        case "y":
          phonemes.push("i");
          break;
        case "z":
          phonemes.push("z");
          break;
        default:
          // Keep if ASCII punctuation
          if ([".", ",", "!", "?", ":", ";", "-", " "].includes(c)) {
            phonemes.push(c);
          }
          break;
      }
      i++;
    }
  }

  return phonemes;
}

function isVowel(ch: string): boolean {
  return ["a", "ă", "â", "î", "e", "i", "o", "u"].includes(ch?.toLowerCase());
}

/**
 * Encodes normalized Romanian text into Piper VITS phoneme ID sequence.
 * Follows Piper VITS convention:
 * - BOS symbol `^` (ID 1)
 * - Interspersed padding symbol `_` (ID 0) between phonemes
 * - EOS symbol `$` (ID 2)
 */
export function textToPiperPhonemeIds(
  normalizedText: string,
  phonemeIdMap: Record<string, number[]>
): number[] {
  const phonemes = phonemizeRomanian(normalizedText);
  const padId = phonemeIdMap["_"] ? phonemeIdMap["_"][0] : 0;
  const bosId = phonemeIdMap["^"] ? phonemeIdMap["^"][0] : 1;
  const eosId = phonemeIdMap["$"] ? phonemeIdMap["$"][0] : 2;

  const ids: number[] = [bosId];

  for (const ph of phonemes) {
    ids.push(padId);
    const mapped = phonemeIdMap[ph];
    if (mapped && mapped.length > 0) {
      ids.push(mapped[0]);
    } else {
      // Fallback: if character is in idMap directly
      const direct = phonemeIdMap[ph.toLowerCase()];
      if (direct && direct.length > 0) {
        ids.push(direct[0]);
      } else {
        // Space fallback
        const sp = phonemeIdMap[" "];
        ids.push(sp ? sp[0] : 3);
      }
    }
  }

  ids.push(padId);
  ids.push(eosId);

  return ids;
}
