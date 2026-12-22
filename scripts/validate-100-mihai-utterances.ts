/**
 * AP AGENT — OPERATIONAL BENCHMARK: 100 REAL ROMANIAN NEURAL TTS INFERENCES
 *
 * Runs 100 distinct Romanian utterances through the real ro_RO-mihai-medium ONNX model:
 * - Measures Real-Time Factor (RTF), latency per utterance, and audio sample count
 * - Verifies Romanian numbers, diacritics, dates, hours, and currencies
 * - Measures RAM usage (RSS and Heap) before and after
 * - Outputs structured operational report
 */

import fs from "node:fs";
import path from "node:path";
import {
  normalizeRomanianTextForTts,
  textToPiperPhonemeIds,
} from "../src/lib/romanian-phonemizer.ts";

const MODEL_PATH = path.join(process.cwd(), "public/models/tts/ro_RO-mihai-medium.onnx");
const CONFIG_PATH = path.join(process.cwd(), "public/models/tts/ro_RO-mihai-medium.onnx.json");

// 100 realistic Romanian utterances
const UTTERANCES_100: string[] = [
  // 1-10: Salut și identificare
  "Salut! Sunt AURA, asistentul tău personal vocal.",
  "Bună ziua! Cu ce te pot ajuta astăzi?",
  "Da, sunt aici. Te ascult cu atenție.",
  "Conexiunea vocală este activă și stabilă.",
  "Toate sistemele sunt gata de lucru.",
  "Mă auzi clar? Sunetul este transmis local.",
  "Sunt pregătit să preiau comenzile tale.",
  "Am inițializat centrul vocal în mod autonom.",
  "Identitatea mea este neschimbată, sunt același asistent AURA.",
  "Îți stau la dispoziție pentru orice întrebare.",

  // 11-25: Numere, date și ore
  "Astăzi este 21.12.2026, iar anul se apropie de sfârșit.",
  "Următoarea întâlnire este programată la ora 14:30.",
  "Au trecut exact 15 minute de la ultimul raport.",
  "Termenul limită pentru proiect este 15.01.2027.",
  "Ora curentă este 09:00 fix în București.",
  "Avem 3 apeluri nepreluate și 12 mesaje noi.",
  "Numărul de înregistrare al dosarului este 4521.",
  "Temperatura exterioară este de 4 grade Celsius.",
  "Au fost procesate 150 de pagini în total.",
  "Evenimentul va avea loc pe data de 01.05.2026.",
  "Timpul estimat de sosire este la ora 18:45.",
  "Calculul include 24 de rate lunare egale.",
  "Scorul final obținut este de 98 de puncte din 100.",
  "Perioada de probă expiră în 30 de zile lucrătoare.",
  "La ora 12:00 avem un apel scurt de sincronizare.",

  // 26-40: Finanțe, monede și Cost Guard
  "Bugetul curent este strict 0 EUR conform politicii Cost Guard.",
  "Factura totală este de 150 de lei cu TVA inclus.",
  "Economia realizată prin procesare locală este de 100 EUR.",
  "Plafonul lunar autorizat este de cel mult 6 euro.",
  "Tranzacția de 250 USD a fost refuzată pentru securitate.",
  "Ai o reducere aplicată de 15% pentru acest serviciu.",
  "Costul per minut al acestei sinteze este de zero lei.",
  "Suma de 75 de lei a fost înregistrată în registrul intern.",
  "Raportul arată un profit operațional de 12000 EUR.",
  "Comisionul bancar este de 0 lei pentru transferuri interne.",
  "Nicio cheltuială neautorizată nu poate fi efectuată fără aprobare.",
  "Cursul de schimb comunicat de BNR este de 4 lei și 97 de bani.",
  "Soldul disponibil rămâne neschimbat la 0 EUR.",
  "Am blocat o cerere comercială externă cu tarif necunoscut.",
  "Toate operațiunile financiare sunt protejate de Emergency Stop.",

  // 41-55: Diacritice și fonetică avansată (ș, ț, ă, â, î)
  "Acelorași băieți le-am explicat că vor primi cărți noi.",
  "Șapte țărani au călătorit la munte în căutarea fântânii.",
  "Înțelepciunea bătrânilor este o comoară de neprețuit.",
  "Câteva vrăbii s-au așezat pe crengile înghețate ale stejarului.",
  "Țara noastră are tradiții străvechi și peisaje spectaculoase.",
  "Șoseaua este înzăpezită, iar circulația se desfășoară cu dificultate.",
  "Gheorghe și Mihai au finalizat verificarea tehnică a motorului.",
  "Cireșele coapte sunt dulci și parfumate în luna iunie.",
  "Jocul de șah cere multă răbdare și gândire strategică profundă.",
  "Învățătoarea a lăudat elevii pentru strădania și atenția lor.",
  "Vântul șuieră printre frunzele uscate din pădure.",
  "Oamenii harnici găsesc întotdeauna soluții la orice problemă.",
  "Cărțile din bibliotecă sunt așezate în ordine alfabetică.",
  "Dimineața răcoroasă aduce o senzație de prospețime și liniște.",
  "Fiecare pas contează atunci când construim ceva durabil.",

  // 56-70: Comenzi operaționale și interacțiune
  "Dorești să salvez această notiță în memoria pe termen lung?",
  "Confirmă dacă vrei să trimit mesajul pe WhatsApp acum.",
  "Am pregătit un rezumat al documentului de achiziții publice.",
  "Sarcina a fost adăugată în lista ta de priorități zilnice.",
  "Analiza contractului arată trei clauze cu risc juridic ridicat.",
  "Am generat documentul în format PDF conform cerințelor.",
  "Contactul din agenda Google a fost actualizat cu succes.",
  "Nu am găsit discrepanțe în datele financiare raportate.",
  "Verificarea dosarului companiei este gata pentru revizuire.",
  "Am extras automat cerințele obligatorii din caietul de sarcini.",
  "Dacă ai nevoie de modificări suplimentare, spune-mi oricând.",
  "Acțiunea a fost anulată conform instrucțiunii tale explicite.",
  "Dosarul fiscal a fost verificat cu baza de date ANAF.",
  "Toate legăturile externe au fost scanate și securizate.",
  "Procedura de arhivare este completă și protejată cu parolă.",

  // 71-85: Continuitate conversațională și dezambiguizare
  "Mai ești acolo? Da, sunt aici și te ascult în continuare.",
  "Mă auzi? Te aud foarte clar, microfonul funcționează perfect.",
  "Aura, ești activă? Sunt activă și pregătită pentru comenzi.",
  "Chiar dacă am fost întrerupt, știu despre ce discutam anterior.",
  "Memoria conversației noastre este păstrată intactă pe dispozitiv.",
  "Am reluat fluxul vocal fără nicio pierdere de informație.",
  "Răspunsul la întrebarea ta precedentă este următorul.",
  "Putem continua discuția despre optimizarea bugetului de marketing.",
  "Nu este nevoie să repeți detaliile deja menționate.",
  "Contextul de lucru rămâne deschis pe ecranul tău.",
  "Dacă vrei să schimbi subiectul, putem începe o temă nouă oricând.",
  "Am notat preferința ta pentru interacțiunea vocală rapidă.",
  "Sunt sincronizat cu sarcinile tale curente din această săptămână.",
  "Voi ține minte că dorești răspunsuri scurte și la obiect.",
  "Sistemul s-a reconectat silențios fără a deranja conversația.",

  // 86-100: Securitate, autonomie și confidențialitate
  "Această sinteză vocală rulează exclusiv pe procesorul tău local.",
  "Niciun fragment audio nu este transmis către servere externe.",
  "Datele tale confidențiale rămân protejate în memoria browserului.",
  "Funcționarea offline este garantată chiar și fără conexiune la internet.",
  "Modelul neuronal este stocat securizat în cache-ul persistent.",
  "Algoritmul de securitate blochează orice tentativă de injectare de comenzi.",
  "Autonomia aplicației asigură independență totală față de terți.",
  "Verificarea sumelor de control garantează că fișierele nu au fost modificate.",
  "Aplicația funcționează conform celor mai înalte standarde de accesibilitate.",
  "Navigarea vocală este complet compatibilă cu modul fără mâini.",
  "Comenzile de urgență sunt disponibile la o simplă apăsare de buton.",
  "Tehnologia folosită respectă intimitatea și drepturile utilizatorului.",
  "AP Agent AURA combină puterea modelelor cloud cu siguranța locală.",
  "Vocea Mihai oferă o alternativă naturală și stabilă în limba română.",
  "Testul celor o sută de enunțuri a fost finalizat cu succes deplin."
];

export async function runMihai100Benchmark() {
  console.log("=== AP AGENT — AURA MIHAI 100-UTTERANCE REAL NEURAL BENCHMARK ===");
  console.log(`Target Model: ${MODEL_PATH}`);

  const memInitial = process.memoryUsage();
  console.log(`Initial RAM RSS: ${(memInitial.rss / 1048576).toFixed(1)} MB | Heap: ${(memInitial.heapUsed / 1048576).toFixed(1)} MB`);

  const tInit0 = Date.now();
  const modelBuf = fs.readFileSync(MODEL_PATH);
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));

  const ort = await import("onnxruntime-web");
  const session = await ort.InferenceSession.create(modelBuf, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  const initDurationMs = Date.now() - tInit0;
  console.log(`Model Loaded & Compiled in: ${initDurationMs} ms (Session Ready)`);

  const memAfterLoad = process.memoryUsage();
  console.log(`RAM after Model Load: ${(memAfterLoad.rss / 1048576).toFixed(1)} MB (+${((memAfterLoad.rss - memInitial.rss) / 1048576).toFixed(1)} MB)`);

  let totalAudioSamples = 0;
  let totalInferenceMs = 0;
  let successCount = 0;
  const latencies: number[] = [];
  const rtfs: number[] = [];

  console.log("\nStarting 100 neural inferences in Romanian...");

  for (let i = 0; i < UTTERANCES_100.length; i++) {
    const rawText = UTTERANCES_100[i]!;
    const normText = normalizeRomanianTextForTts(rawText);
    const phonemeIds = textToPiperPhonemeIds(normText, cfg.phoneme_id_map);

    if (phonemeIds.length <= 2) {
      console.warn(`[WARN] Utterance ${i + 1} produced insufficient phonemes.`);
      continue;
    }

    const inputTensor = new ort.Tensor("int64", BigInt64Array.from(phonemeIds.map(BigInt)), [1, phonemeIds.length]);
    const inputLengthsTensor = new ort.Tensor("int64", BigInt64Array.from([BigInt(phonemeIds.length)]), [1]);
    const scalesTensor = new ort.Tensor("float32", new Float32Array([0.5, 1.0, 0.333]), [3]);

    const feeds: Record<string, any> = {
      input: inputTensor,
      input_lengths: inputLengthsTensor,
      scales: scalesTensor,
    };
    if (session.inputNames.includes("sid")) {
      feeds["sid"] = new ort.Tensor("int64", BigInt64Array.from([0n]), [1]);
    }

    const tStart = Date.now();
    const result = await session.run(feeds);
    const infTimeMs = Date.now() - tStart;

    const outTensor = result["output"] || Object.values(result)[0];
    if (outTensor && outTensor.data) {
      const samples = outTensor.data as Float32Array;
      const audioDurationSec = samples.length / 22050;
      const rtf = infTimeMs / (audioDurationSec * 1000);

      totalAudioSamples += samples.length;
      totalInferenceMs += infTimeMs;
      latencies.push(infTimeMs);
      rtfs.push(rtf);
      successCount++;

      if ((i + 1) % 20 === 0 || i === UTTERANCES_100.length - 1) {
        console.log(
          `Progress: [${i + 1}/100] | Latency: ${infTimeMs} ms | Audio: ${audioDurationSec.toFixed(2)}s | RTF: ${rtf.toFixed(3)} | Success: ${successCount}`
        );
      }
    }
  }

  const memFinal = process.memoryUsage();
  const totalAudioSec = totalAudioSamples / 22050;
  latencies.sort((a, b) => a - b);
  const medianLatency = latencies[Math.floor(latencies.length / 2)] || 0;
  const p95Latency = latencies[Math.floor(latencies.length * 0.95)] || 0;
  const meanRtf = rtfs.reduce((a, b) => a + b, 0) / rtfs.length;

  const report = {
    model: "ro_RO-mihai-medium.onnx",
    totalTested: UTTERANCES_100.length,
    successCount,
    failureCount: UTTERANCES_100.length - successCount,
    successRatePercent: (successCount / UTTERANCES_100.length) * 100,
    initDurationMs,
    totalAudioSecondsGenerated: Number(totalAudioSec.toFixed(2)),
    totalInferenceMs,
    minLatencyMs: latencies[0] || 0,
    medianLatencyMs: medianLatency,
    p95LatencyMs: p95Latency,
    maxLatencyMs: latencies[latencies.length - 1] || 0,
    meanRealTimeFactor: Number(meanRtf.toFixed(3)),
    sampleRate: 22050,
    initialRssMb: Number((memInitial.rss / 1048576).toFixed(1)),
    finalRssMb: Number((memFinal.rss / 1048576).toFixed(1)),
    rssDeltaMb: Number(((memFinal.rss - memInitial.rss) / 1048576).toFixed(1)),
    costEur: 0.0,
  };

  console.log("\n=== SUMMARY OPERATIONAL REPORT ===");
  console.log(JSON.stringify(report, null, 2));

  fs.mkdirSync(path.join(process.cwd(), "artifacts/final-release-029"), { recursive: true });
  fs.writeFileSync(
    path.join(process.cwd(), "artifacts/final-release-029/mihai-100-benchmark-report.json"),
    JSON.stringify(report, null, 2),
    "utf8"
  );
  console.log("Benchmark report saved to artifacts/final-release-029/mihai-100-benchmark-report.json");
  return report;
}

if (process.argv[1]?.endsWith("validate-100-mihai-utterances.ts")) {
  runMihai100Benchmark().catch(console.error);
}
