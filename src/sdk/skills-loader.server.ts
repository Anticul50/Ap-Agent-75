/**
 * Încarcă competențe din fișiere SKILL.md (formatul deschis Agent Skills), doar pe server.
 *
 *   skills/<nume>/SKILL.md
 *   ---
 *   name: nume-cu-cratime            (obligatoriu, la fel ca dosarul)
 *   description: când se folosește   (obligatoriu)
 *   title: Nume afișat               (opțional, extensie AP Agent)
 *   summary: un rând                 (opțional)
 *   categories: ["analiză"]          (opțional, listă JSON)
 *   triggers: ["cuvânt", "frază"]    (opțional, listă JSON)
 *   source: ap-agent | extern        (opțional; implicit „extern”)
 *   ---
 *   Regulile, în text.
 *
 * Siguranță: se citește DOAR textul din SKILL.md. Scripturile sau alte fișiere din dosar
 * nu se rulează și nu se citesc. Competențele externe pornesc oprite, până le pornește utilizatorul.
 * Acțiunile (trimitere, plată, ștergere) rămân sub regulile aplicației, orice ar scrie într-o competență.
 */
import fs from "node:fs";
import path from "node:path";
import type { CatalogSkill } from "./skills-catalog";

const MAX_BODY = 4000;
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseFrontmatter(text: string): { meta: Record<string, unknown>; body: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text.replace(/^\uFEFF/, ""));
  if (!m) return null;
  const meta: Record<string, unknown> = {};
  const lines = m[1]!.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i]!);
    if (!kv) continue;
    const key = kv[1]!;
    let raw = kv[2]!.trim();
    // Text pe mai multe rânduri: „description: >” sau continuat cu rânduri retrase.
    if (/^[>|][+-]?$/.test(raw) || (raw && !raw.startsWith("["))) {
      const more: string[] = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]!)) more.push(lines[++i]!.trim());
      raw = [/^[>|][+-]?$/.test(raw) ? "" : raw, ...more].join(" ").trim();
    }
    if (raw.startsWith("[")) {
      try {
        meta[key] = JSON.parse(raw);
        continue;
      } catch {
        /* nu e JSON: rămâne text */
      }
    }
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) raw = raw.slice(1, -1);
    meta[key] = raw;
  }
  return { meta, body: m[2]!.trim() };
}

const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean) : []);

export function parseSkillFile(dirName: string, text: string, maxBody = MAX_BODY): CatalogSkill | string {
  const parsed = parseFrontmatter(text);
  if (!parsed) return `${dirName}: lipsește antetul ---`;
  const { meta, body } = parsed;
  const name = String(meta.name || "").trim();
  const description = String(meta.description || "").trim();
  if (!NAME_RE.test(name)) return `${dirName}: „name” lipsește sau nu e de forma litere-mici-cu-cratime`;
  if (name !== dirName) return `${dirName}: „name” (${name}) diferă de numele dosarului`;
  if (!description) return `${dirName}: lipsește „description”`;
  if (!body) return `${dirName}: fără reguli`;
  const source = meta.source === "ap-agent" ? "ap-agent" : "extern";
  return {
    id: `file:${name}`,
    name: String(meta.title || name).slice(0, 80),
    l0: String(meta.summary || description).slice(0, 180),
    l1: description.slice(0, 500),
    body: body.slice(0, maxBody),
    categories: strList(meta.categories),
    triggers: strList(meta.triggers),
    source,
    defaultOff: source !== "ap-agent",
    origin: `skills/${dirName}/SKILL.md`,
  };
}

export function loadSkillsFromDir(dir: string): { skills: CatalogSkill[]; errors: string[] } {
  const skills: CatalogSkill[] = [];
  const errors: string[] = [];
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { skills, errors };
  }
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith(".")) continue;
    const file = path.join(dir, e.name, "SKILL.md");
    try {
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.size > 64_000) {
        errors.push(`${e.name}: SKILL.md lipsă sau prea mare`);
        continue;
      }
      const r = parseSkillFile(e.name, fs.readFileSync(file, "utf8"));
      if (typeof r === "string") errors.push(r);
      else skills.push(r);
    } catch {
      errors.push(`${e.name}: nu pot citi SKILL.md`);
    }
  }
  skills.sort((a, b) => a.name.localeCompare(b.name, "ro"));
  return { skills, errors };
}
