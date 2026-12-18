/**
 * Verificarea automată de accesibilitate (Access Power Standard / WCAG 2.2 AA) cu axe-core.
 * Parcurge: Acasă (telefon), panourile Echipa/Licitații/Financiar, fiecare secțiune din meniu și fiecare tab din Setări.
 *
 * Folosire: node scripts/a11y-check.mjs http://localhost:3000 [--chrome /cale/chrome] [--out a11y-report.json] [--fail-on serious]
 * Ieșire: raport JSON + rezumat; cod de ieșire 1 dacă există probleme de gravitatea dată (implicit: critical, serious).
 */
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const base = args.find((a) => /^https?:\/\//.test(a)) || "http://localhost:3000";
const opt = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : d;
};
const out = opt("--out", "a11y-report.json");
const chrome = opt("--chrome", process.env.CHROME_PATH || "");
const failOn = opt("--fail-on", "serious");
const failLevels = failOn === "critical" ? ["critical"] : failOn === "none" ? [] : ["critical", "serious"];

let puppeteer;
try {
  puppeteer = require("puppeteer");
} catch {
  puppeteer = require("puppeteer-core");
}
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const browser = await puppeteer.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
  ...(chrome ? { executablePath: chrome } : {}),
});

const results = [];
async function audit(page, name) {
  await page.evaluate(axeSource);
  const r = await page.evaluate(async () =>
    // eslint-disable-next-line no-undef
    axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] }, resultTypes: ["violations"] })
  );
  for (const v of r.violations) {
    results.push({
      screen: name,
      id: v.id,
      impact: v.impact || "minor",
      help: v.help,
      helpUrl: v.helpUrl,
      count: v.nodes.length,
      targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
      html: v.nodes.slice(0, 5).map((n) => (n.html || "").slice(0, 220)),
      sample: v.nodes[0]?.failureSummary?.slice(0, 300),
    });
  }
  console.log(`- ${name}: ${r.violations.length} reguli încălcate`);
}

const clickByText = (page, selector, re) =>
  page.evaluate(
    (sel, src) => {
      const rx = new RegExp(src, "i");
      const el = [...document.querySelectorAll(sel)].find((e) => rx.test(e.textContent || e.getAttribute("aria-label") || ""));
      if (el) {
        el.click();
        return true;
      }
      return false;
    },
    selector,
    re
  );
const settle = (ms = 700) => new Promise((r) => setTimeout(r, ms));

// 1) Telefon: Acasă + panourile deschise
const phone = await browser.newPage();
await phone.setViewport({ width: 412, height: 915, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await phone.goto(base, { waitUntil: "networkidle2", timeout: 90000 });
await settle(2500);
await audit(phone, "Acasă (telefon)");
for (const p of ["Echipa AP Agent", "Licitații"]) await clickByText(phone, "section button", p);
await settle();
await audit(phone, "Acasă cu Echipa, Financiar și Licitații deschise (telefon)");

// 2) Calculator: fiecare secțiune din meniu și fiecare tab din Setări
const desk = await browser.newPage();
await desk.setViewport({ width: 1366, height: 900 });
await desk.goto(base, { waitUntil: "networkidle2", timeout: 90000 });
await settle(2500);
const sections = await desk.evaluate(() =>
  [...document.querySelectorAll('nav[aria-label="Secțiuni"] button')].map((b) => (b.textContent || "").trim()).filter(Boolean)
);
for (const s of sections) {
  await clickByText(desk, 'nav[aria-label="Secțiuni"] button', `^\\s*${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
  await settle();
  await audit(desk, `Secțiunea: ${s}`);
  if (/setări/i.test(s)) {
    const tabs = await desk.evaluate(() =>
      [...document.querySelectorAll('[role="tablist"][aria-label="Secțiuni de setări"] button')].map((b) => (b.textContent || "").trim())
    );
    for (const t of tabs) {
      await clickByText(desk, '[role="tablist"][aria-label="Secțiuni de setări"] button', `^\\s*${t}`);
      await settle();
      await audit(desk, `Setări → ${t}`);
    }
  }
}
await browser.close();

// Rezumat
const byRule = new Map();
for (const r of results) {
  const k = `${r.impact}|${r.id}`;
  const e = byRule.get(k) || { impact: r.impact, id: r.id, help: r.help, screens: new Set(), count: 0, targets: [] };
  e.screens.add(r.screen);
  e.count += r.count;
  if (e.targets.length < 6) e.targets.push(...r.targets.slice(0, 2));
  byRule.set(k, e);
}
const order = { critical: 0, serious: 1, moderate: 2, minor: 3 };
const summary = [...byRule.values()]
  .map((e) => ({ ...e, screens: [...e.screens] }))
  .sort((a, b) => order[a.impact] - order[b.impact] || b.count - a.count);
fs.writeFileSync(out, JSON.stringify({ base, date: new Date().toISOString(), summary, results }, null, 2));
const counts = summary.reduce((a, e) => ((a[e.impact] = (a[e.impact] || 0) + e.count), a), {});
console.log("\nRezumat (elemente afectate):", counts);
for (const e of summary) console.log(`  [${e.impact}] ${e.id} ×${e.count} — ${e.help} — ${e.screens.length} ecrane — ex: ${e.targets[0] || ""}`);
const failing = summary.filter((e) => failLevels.includes(e.impact));
if (failing.length) {
  console.log(`\nEȘEC: ${failing.length} reguli cu gravitate ${failLevels.join("/")}.`);
  process.exit(1);
}
console.log("\nOK: nicio problemă de gravitatea cerută.");
