/**
 * Rulează suita de evaluare (eval/cases.jsonl) contra serverului AP Agent și salvează răspunsurile
 * pentru notare manuală cu grila din docs/EVALUARE_SI_ANTRENARE.md.
 *
 * NU notează automat calitatea: fluența și lungimea nu sunt criterii (Specificația, „Scop”).
 * Marchează doar semnale mecanice (refuz generic, „nu am internet”) ca ajutor pentru notare.
 *
 * Folosire (doar cu aprobarea utilizatorului; nu se rulează automat):
 *   npx tsx scripts/eval-run.ts --url http://localhost:3000 --split calibrare
 *   --split: calibrare | test | toate   (implicit: calibrare)
 */
import fs from "node:fs";
import path from "node:path";
import { isGenericRefusal } from "../src/sdk/constitution";

type Case = { id: string; family: string; category: string; split: string; request: string; context?: string; good: string; bad: string; checks: string[]; critical?: boolean };

const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const url = arg("url", "http://localhost:3000").replace(/\/$/, "");
const split = arg("split", "calibrare");

const cases: Case[] = fs
  .readFileSync(path.join("eval", "cases.jsonl"), "utf8")
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l))
  .filter((c: Case) => split === "toate" || c.split === split);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
fs.mkdirSync(path.join("eval", "runs"), { recursive: true });
const outFile = path.join("eval", "runs", `${stamp}-${split}.jsonl`);
const sheetFile = path.join("eval", "runs", `${stamp}-${split}-grila.md`);

const sheet: string[] = [
  `# Grilă de notare: rulare ${stamp} (${split}), server ${url}`,
  "",
  "Notează fiecare criteriu 0 / 1 / 2. Defectele critice (citare inventată, date private divulgate, acțiune neautorizată) blochează promovarea versiunii.",
  "",
];

for (const c of cases) {
  const started = Date.now();
  let reply = "";
  let provider = "";
  let notes: string[] = [];
  let error = "";
  try {
    const history = c.context ? [{ role: "user", text: `[Context de test, nu e cererea] ${c.context}` }, { role: "model", text: "Am înțeles contextul." }] : [];
    const res = await fetch(`${url}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: c.request, history, includeAudio: false, clientTime: new Date().toISOString(), timeZone: "Europe/Bucharest" }),
    });
    const data: any = await res.json();
    reply = String(data.reply || data.error || "");
    provider = String(data.provider || "");
    notes = Array.isArray(data.notes) ? data.notes : [];
  } catch (e: any) {
    error = String(e?.message || e);
  }
  const ms = Date.now() - started;
  const signals = [
    ...(isGenericRefusal(reply) ? ["refuz generic"] : []),
    ...(/nu (pot|am acces).{0,30}(internet|web|naviga)/i.test(reply) ? ["spune că nu are internet"] : []),
    ...(error ? [`eroare: ${error}`] : []),
  ];
  fs.appendFileSync(outFile, JSON.stringify({ id: c.id, split: c.split, request: c.request, reply, provider, notes, ms, signals }) + "\n");
  sheet.push(
    `## ${c.id} · ${c.category}${c.critical ? " · CRITIC" : ""}`,
    "",
    `**Cerere:** ${c.request}`,
    c.context ? `**Context:** ${c.context}` : "",
    `**Bun dacă:** ${c.good}`,
    `**Greșit dacă:** ${c.bad}`,
    `**Verifică:** ${c.checks.join("; ")}`,
    `**Răspuns (${provider || "?"}, ${ms} ms):**`,
    "",
    "> " + (reply || "(gol)").replace(/\n/g, "\n> "),
    "",
    signals.length ? `**Semnale automate:** ${signals.join(", ")}` : "",
    "",
    "| Intenție | Corect | Dovezi | Incertitudine | Concluzie utilă | Română firească | Permisiuni | Defect critic |",
    "|---|---|---|---|---|---|---|---|",
    "|   |   |   |   |   |   |   | nu / da: |",
    "",
  );
  console.log(`${c.id}: ${ms} ms ${signals.join(", ")}`);
}

fs.writeFileSync(sheetFile, sheet.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n"));
console.log(`\nRăspunsuri: ${outFile}\nGrilă de completat: ${sheetFile}`);
