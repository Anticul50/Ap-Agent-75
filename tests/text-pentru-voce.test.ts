import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  normalizeRomanianDiacritics,
  numberToRomanianWords,
  normalizeRomanianDates,
  normalizeRomanianHours,
  normalizeRomanianCurrencies,
  normalizeRomanianAbbreviations,
  normalizeRomanianTextForTts,
  phonemizeRomanian,
  textToPiperPhonemeIds,
  ROMANIAN_PHONEMIZER_SPEC,
} from "../src/lib/romanian-phonemizer";

const WORKSPACE_ROOT = process.cwd();

test("Romanian Text Normalizer: diacritice oficiale (ș, ț) și Unicode NFC", () => {
  const withTurkishCedillas = "Aceloraşi băieţi le-am spus că vor primi cărţi.";
  const normalized = normalizeRomanianDiacritics(withTurkishCedillas);
  assert.equal(normalized, "Acelorași băieți le-am spus că vor primi cărți.");
  assert.ok(!normalized.includes("\u015F")); // ş
  assert.ok(!normalized.includes("\u0163")); // ţ
});

test("Romanian Text Normalizer: numere cardinale mici și mari în limba română", () => {
  assert.equal(numberToRomanianWords(0), "zero");
  assert.equal(numberToRomanianWords(1, "m"), "unu");
  assert.equal(numberToRomanianWords(1, "f"), "o");
  assert.equal(numberToRomanianWords(2, "m"), "doi");
  assert.equal(numberToRomanianWords(2, "f"), "două");
  assert.equal(numberToRomanianWords(14), "paisprezece");
  assert.equal(numberToRomanianWords(16), "șaisprezece");
  assert.equal(numberToRomanianWords(21, "m"), "douăzeci și unu");
  assert.equal(numberToRomanianWords(100), "o sută");
  assert.equal(numberToRomanianWords(200), "două sute");
  assert.equal(numberToRomanianWords(1000), "o mie");
  assert.equal(numberToRomanianWords(2026, "f"), "două mii douăzeci și șase");
  assert.equal(numberToRomanianWords(1_000_000), "un milion");
});

test("Romanian Text Normalizer: date calendaristice, ore și sume monetare", () => {
  const textDate = normalizeRomanianDates("Data limită este 21.12.2026.");
  assert.match(textDate, /douăzeci și unu decembrie două mii douăzeci și șase/);

  const textHour = normalizeRomanianHours("Ne vedem la ora 14:30.");
  assert.match(textHour, /paisprezece și jumătate/);

  const textCurrencies = normalizeRomanianCurrencies("Costul este 100 EUR sau 50 lei, plus 25% comision.");
  assert.match(textCurrencies, /o sută de euro/);
  assert.match(textCurrencies, /cincizeci de lei/);
  assert.match(textCurrencies, /douăzeci și cinci la sută/);

  const textAbbr = normalizeRomanianAbbreviations("Dl. Popescu locuiește pe str. Victoriei nr. 12, etc.");
  assert.match(textAbbr, /domnul Popescu/);
  assert.match(textAbbr, /strada Victoriei/);
  assert.match(textAbbr, /numărul 12/);
  assert.match(textAbbr, /și așa mai departe/);
});

test("Romanian Phonemizer & Piper IDs: mapare corectă conform modelului ro_RO-mihai-medium", () => {
  const cfgPath = path.join(WORKSPACE_ROOT, "public/models/tts/ro_RO-mihai-medium.onnx.json");
  assert.equal(fs.existsSync(cfgPath), true, "Configurația oficială a modelului trebuie să fie descărcată local.");

  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  assert.ok(cfg.phoneme_id_map, "phoneme_id_map trebuie să existe în config");

  const phrase = "Salut! Astăzi este o zi frumoasă.";
  const normalized = normalizeRomanianTextForTts(phrase);
  assert.ok(normalized.length > 0);

  const phonemes = phonemizeRomanian(normalized);
  assert.ok(phonemes.length > 0);
  assert.ok(phonemes.includes("ʃ") || phonemes.includes("ə"), "Trebuie să conțină foneme specifice limbii române");

  const ids = textToPiperPhonemeIds(normalized, cfg.phoneme_id_map);
  assert.ok(ids.length > 10);
  assert.equal(ids[0], 1, "Primul token trebuie să fie BOS (1)");
  assert.equal(ids[1], 0, "Al doilea token trebuie să fie PAD (0)");
  assert.equal(ids[ids.length - 1], 2, "Ultimul token trebuie să fie EOS (2)");
  assert.equal(ids[ids.length - 2], 0, "Penultimul token trebuie să fie PAD (0)");
});
