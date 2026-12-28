/**
 * Etapa 2: leagă uneltele existente din server de Aura (fără rute paralele).
 * Toate apelurile trec prin rutele existente (cu Cost Guard și protecțiile Jules intacte).
 */
import type { AgentAction } from "./agent-types";
import type { AuraReadToolOutcome } from "./aura-google-tools";
import { apiFetch } from "./access-key";
import { checkDailySelfHeal, selfHealJournal } from "./self-heal";

export interface ConfirmedStage2WriteExecution {
  pendingLabel: string;
  failedPrefix: string;
  journalKey: string;
  journalDetail: string;
  work: Promise<string>;
}

export interface AttachedPhotoPayload {
  imageBase64: string;
  mimeType: string;
  name?: string;
}

export interface StoredJulesPreview {
  previewId: string;
  filePath: string;
  before: string;
  after: string;
  planId?: string;
  title?: string;
  repo?: string;
  applied?: boolean;
}

export interface Stage2HttpResponse {
  ok: boolean;
  status: number;
  data: any;
}

export type Stage2FetchJson = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
) => Promise<Stage2HttpResponse>;

export interface Stage2Deps {
  fetchJson?: Stage2FetchJson;
  lastPhoto?: AttachedPhotoPayload | null;
  activePreview?: StoredJulesPreview | null;
  onPreviewCreated?: (preview: StoredJulesPreview) => void;
  onPreviewApplied?: (previewId: string) => void;
  onPreviewRolledBack?: (previewId: string) => void;
  isProduction?: boolean;
}

export const DEFAULT_JULES_REPO = "Anticul50/Ap-Agent-75";

export const STAGE2_OFFLINE_VERIFY_MESSAGE =
  "Nu am putut verifica datele: nu am legătură cu serverul. Încearcă din nou.";

export interface Stage2CodeDiff {
  previewId: string;
  filePath: string;
  addedCount: number;
  removedCount: number;
  diffText: string;
  isLong: boolean;
}

export interface Stage2ReadOutcomeDataWithDiff {
  kind: "data";
  tag: string;
  summary: string;
  dataText?: string;
  codeDiff?: Stage2CodeDiff;
}

export type Stage2ReadOutcome =
  | AuraReadToolOutcome
  | Stage2ReadOutcomeDataWithDiff
  | {
      kind: "button";
      tag: string;
      summary: string;
      button: { label: string; kind: "photo_pick" };
    };

export type Stage2PrepareResult =
  | { status: "ready"; action: AgentAction }
  | { status: "ambiguous"; message: string; candidates: string[] }
  | { status: "empty"; message: string }
  | { status: "missing_input"; message: string }
  | { status: "error"; message: string };

const defaultFetchJson: Stage2FetchJson = async (url, init) => {
  const res = await apiFetch(url, {
    method: init?.method || "GET",
    headers: init?.headers,
    body: init?.body,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
};

function norm(v: unknown): string {
  return String(v || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function serverErrorMessage(resp: Stage2HttpResponse, fallback: string): string {
  const raw =
    (typeof resp.data?.error === "string" && resp.data.error.trim()) ||
    (typeof resp.data?.message === "string" && resp.data.message.trim()) ||
    "";
  if (raw) {
    if (resp.status === 401 || resp.status === 403) {
      return `${raw} (lipsește cheia de acces sau permisiunea necesară).`;
    }
    return raw;
  }
  if (resp.status === 401 || resp.status === 403) {
    return `${fallback} Lipsește cheia de acces sau permisiunea necesară (HTTP ${resp.status}).`;
  }
  if (resp.status === 503) {
    return `${fallback} Serviciul nu este configurat — lipsește cheia API sau contul (HTTP 503).`;
  }
  return `${fallback} (HTTP ${resp.status}).`;
}

function clip(text: unknown, max = 1600): string {
  const s = String(text ?? "").trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function resolvePhotoInput(act: AgentAction, lastPhoto?: AttachedPhotoPayload | null): AttachedPhotoPayload | null {
  const directB64 = String(act.imageBase64 || "").trim();
  if (directB64) {
    return {
      imageBase64: directB64,
      mimeType: String(act.mimeType || "image/jpeg").trim() || "image/jpeg",
      name: act.title || "imagine",
    };
  }
  if (lastPhoto && String(lastPhoto.imageBase64 || "").trim()) {
    return {
      imageBase64: lastPhoto.imageBase64.trim(),
      mimeType: String(lastPhoto.mimeType || "image/jpeg").trim() || "image/jpeg",
      name: lastPhoto.name,
    };
  }
  return null;
}

export const STAGE2_SAFE_ACTION_TYPES: ReadonlySet<string> = new Set([
  "photo_describe",
  "document_scan",
  "photo_pick",
  "decision_check",
  "protein_find",
  "briefing_read",
  "report_make",
  "campaign_draft",
  "efactura_list",
  "jules_preview",
  "self_heal_analyze",
]);

export const STAGE2_CONFIRM_ACTION_TYPES: ReadonlySet<string> = new Set([
  "report_send",
  "campaign_publish",
  "flow_run",
  "scene_run",
  "jules_apply",
  "jules_rollback",
  "self_heal_apply",
  "self_heal_rollback",
]);

function describeFlowSummary(flow: any): string {
  const desc = String(flow?.description || flow?.summary || "").trim();
  if (desc) return desc;
  const trigger = flow?.trigger?.type || flow?.trigger || "";
  const steps = Array.isArray(flow?.steps)
    ? flow.steps.map((s: any) => s?.name || s?.type || s?.action || "").filter(Boolean)
    : Array.isArray(flow?.actions)
      ? flow.actions.map((s: any) => s?.name || s?.type || s?.action || "").filter(Boolean)
      : [];
  const parts: string[] = [];
  if (trigger) parts.push(`declanșator: ${trigger}`);
  if (steps.length > 0) parts.push(`pași: ${steps.slice(0, 4).join(", ")}`);
  return parts.join("; ") || "rulează fluxul definit în automatizări";
}

function describeSceneDevices(scene: any): string {
  const parts: string[] = [];
  if (scene?.target) parts.push(String(scene.target));
  if (scene?.entityId) parts.push(String(scene.entityId));
  if (scene?.domain || scene?.service) {
    parts.push(`${scene.domain || "dispozitiv"}.${scene.service || "acțiune"}`);
  }
  if (Array.isArray(scene?.devices) && scene.devices.length > 0) {
    parts.push(scene.devices.map((d: any) => d?.name || d?.entityId || String(d)).filter(Boolean).join(", "));
  }
  if (Array.isArray(scene?.actions) && scene.actions.length > 0) {
    parts.push(
      scene.actions
        .map((a: any) => a?.entityId || a?.target || (a?.domain ? `${a.domain}.${a.service || ""}` : ""))
        .filter(Boolean)
        .join(", ")
    );
  }
  const unique = Array.from(new Set(parts.map((p) => p.trim()).filter(Boolean)));
  return unique.length > 0 ? unique.join(" · ") : "dispozitivele asociate scenei";
}

export function channelDestinationLabel(channel: string): string {
  const ch = String(channel || "").trim().toLowerCase();
  if (ch === "telegram") return "pe Telegram, la conversația ta configurată";
  if (ch === "slack") return "pe Slack, la canalul configurat";
  if (ch === "webhook") return "la webhook-ul configurat";
  return "la destinația configurată a canalului";
}

function isCustomRecipientRequested(recipient?: string, to?: string, channel?: string): boolean {
  const raw = String(recipient || to || "").trim();
  if (!raw) return false;
  const n = norm(raw);
  const ch = norm(channel || "");
  if (!n || n === ch) return false;
  if (
    /^(telegram|slack|webhook|canalul configurat|conversa[tț]ia configurat[aă]|conversa[tț]ia ta configurat[aă]|webhook-ul configurat|destina[tț]ia configurat[aă]|configurat)$/.test(
      n
    )
  ) {
    return false;
  }
  return true;
}

/**
 * Calculează diferența reală pe linii (LCS + 3 linii de context) fără trunchiere.
 */
export function computeUnifiedLineDiff(
  before: string,
  after: string,
  contextLines = 3
): { diffText: string; addedCount: number; removedCount: number; isLong: boolean } {
  const oldLines = before.replace(/\r\n/g, "\n").split("\n");
  const newLines = after.replace(/\r\n/g, "\n").split("\n");
  if (before === "" && after === "") {
    return { diffText: "(nicio modificare)", addedCount: 0, removedCount: 0, isLong: false };
  }

  // Eliminăm prefixul și sufixul identic pentru a păstra tabela LCS mică și rapidă chiar și pe fișiere mari.
  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const a = oldLines.slice(prefix, oldLines.length - suffix);
  const b = newLines.slice(prefix, newLines.length - suffix);

  type Edit = { kind: " " | "+" | "-"; line: string; oldNo?: number; newNo?: number };
  const middle: Edit[] = [];

  if (a.length * b.length <= 2_500_000) {
    const m = a.length;
    const n = b.length;
    const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (a[i] === b[j]) {
          dp[i]![j] = dp[i + 1]![j + 1]! + 1;
        } else {
          const down = dp[i + 1]![j]!;
          const right = dp[i]![j + 1]!;
          dp[i]![j] = down >= right ? down : right;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        middle.push({ kind: " ", line: a[i]!, oldNo: prefix + i + 1, newNo: prefix + j + 1 });
        i++;
        j++;
      } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
        middle.push({ kind: "-", line: a[i]!, oldNo: prefix + i + 1 });
        i++;
      } else {
        middle.push({ kind: "+", line: b[j]!, newNo: prefix + j + 1 });
        j++;
      }
    }
    while (i < m) {
      middle.push({ kind: "-", line: a[i]!, oldNo: prefix + i + 1 });
      i++;
    }
    while (j < n) {
      middle.push({ kind: "+", line: b[j]!, newNo: prefix + j + 1 });
      j++;
    }
  } else {
    // Fallback pentru diff-uri uriașe: păstrăm toate liniile schimbate fără trunchiere.
    for (let i = 0; i < a.length; i++) middle.push({ kind: "-", line: a[i]!, oldNo: prefix + i + 1 });
    for (let j = 0; j < b.length; j++) middle.push({ kind: "+", line: b[j]!, newNo: prefix + j + 1 });
  }

  let addedCount = 0;
  let removedCount = 0;
  for (const e of middle) {
    if (e.kind === "+") addedCount++;
    else if (e.kind === "-") removedCount++;
  }
  if (addedCount === 0 && removedCount === 0) {
    return { diffText: "(nicio modificare față de fișierul curent)", addedCount: 0, removedCount: 0, isLong: false };
  }

  const allEdits: Edit[] = [];
  for (let p = 0; p < prefix; p++) {
    allEdits.push({ kind: " ", line: oldLines[p]!, oldNo: p + 1, newNo: p + 1 });
  }
  allEdits.push(...middle);
  for (let s = 0; s < suffix; s++) {
    const oldIdx = oldLines.length - suffix + s;
    const newIdx = newLines.length - suffix + s;
    allEdits.push({ kind: " ", line: oldLines[oldIdx]!, oldNo: oldIdx + 1, newNo: newIdx + 1 });
  }

  const changedIdx: number[] = [];
  for (let k = 0; k < allEdits.length; k++) {
    if (allEdits[k]!.kind !== " ") changedIdx.push(k);
  }

  const ranges: Array<[number, number]> = [];
  for (const idx of changedIdx) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(allEdits.length - 1, idx + contextLines);
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      ranges.push([start, end]);
    }
  }

  const out: string[] = [];
  for (const [start, end] of ranges) {
    const slice = allEdits.slice(start, end + 1);
    const firstOld = slice.find((e) => e.oldNo != null)?.oldNo ?? 1;
    const firstNew = slice.find((e) => e.newNo != null)?.newNo ?? 1;
    const oldSpan = slice.filter((e) => e.kind !== "+").length;
    const newSpan = slice.filter((e) => e.kind !== "-").length;
    out.push(`@@ -${firstOld},${oldSpan} +${firstNew},${newSpan} @@`);
    for (const e of slice) {
      out.push(`${e.kind}${e.line}`);
    }
  }

  const diffText = out.join("\n");
  const isLong = out.length > 24 || diffText.length > 1400;
  return { diffText, addedCount, removedCount, isLong };
}

function findMatches<T extends Record<string, any>>(
  items: T[],
  idHint: string,
  nameHint: string,
  nameGetter: (item: T) => string
): T[] {
  const idClean = String(idHint || "").trim();
  if (idClean) {
    const exactId = items.filter((item) => String(item.id || "").trim() === idClean);
    if (exactId.length === 1) return exactId;
  }
  const q = norm(nameHint || idHint);
  if (!q) return items.length === 1 ? items : [];
  const exact = items.filter((item) => norm(nameGetter(item)) === q);
  if (exact.length > 0) return exact;
  return items.filter((item) => {
    const name = norm(nameGetter(item));
    return name.includes(q) || q.includes(name);
  });
}

function formatMissingSelectionMessage<T extends Record<string, any>>(
  items: T[],
  labelGetter: (item: T) => string,
  nounPlural: string,
  verbPrompt: string
): { candidates: string[]; message: string } {
  const candidates = items.slice(0, 5).map(labelGetter);
  const more = items.length > 5 ? ` (și încă ${items.length - 5})` : "";
  return {
    candidates,
    message: `Nu ai precizat care ${nounPlural}. Iată opțiunile: ${candidates.join("; ")}${more}. Care vrei să ${verbPrompt}?`,
  };
}

export async function runStage2ReadAction(act: AgentAction, deps: Stage2Deps = {}): Promise<Stage2ReadOutcome> {
  const fetchJson = deps.fetchJson || defaultFetchJson;

  if (act.type === "photo_pick") {
    return {
      kind: "button",
      tag: "Google Foto",
      summary: "Apasă butonul „Alege poza” pentru a deschide Google Foto. Fereastra nu se deschide automat.",
      button: { label: "Alege poza", kind: "photo_pick" },
    };
  }

  if (act.type === "photo_describe") {
    const photo = resolvePhotoInput(act, deps.lastPhoto);
    if (!photo) {
      return {
        kind: "missing_input",
        tag: "Lookout",
        summary: "Nu există nicio poză atașată. Atașează sau alege o poză și îți spun ce apare în ea.",
        directMessage: "Nu am găsit nicio poză atașată. Atașează o poză (sau apasă „+” → Fotografii) și o descriu imediat.",
      };
    }
    const resp = await fetchJson("/api/integrations/lookout/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: photo.imageBase64, mimeType: photo.mimeType }),
    });
    if (!resp.ok || resp.data?.ok === false) {
      return {
        kind: "error",
        tag: "Lookout",
        summary: serverErrorMessage(resp, "Nu am putut analiza poza."),
      };
    }
    const d = resp.data?.description;
    if (!d) {
      return { kind: "empty", tag: "Lookout", summary: "Analiza nu a returnat nicio descriere pentru poză." };
    }
    const lines = [
      photo.name ? `Poză: ${photo.name}` : "",
      d.summary ? `Descriere: ${d.summary}` : "",
      Array.isArray(d.objectsDetected) && d.objectsDetected.length > 0
        ? `Elemente detectate: ${d.objectsDetected.join(", ")}`
        : "",
      d.accessibilityNotes ? `Note accesibilitate: ${d.accessibilityNotes}` : "",
    ].filter(Boolean);
    return {
      kind: "data",
      tag: "Lookout",
      summary: "Am analizat poza atașată.",
      dataText: clip(lines.join("\n")),
    };
  }

  if (act.type === "document_scan") {
    const photo = resolvePhotoInput(act, deps.lastPhoto);
    if (!photo) {
      return {
        kind: "missing_input",
        tag: "Document OCR",
        summary: "Nu există nicio poză de document atașată. Atașează documentul ca să îl pot scana.",
        directMessage: "Nu am găsit nicio poză de document atașată. Atașează o poză clară a documentului și îl scanez imediat.",
      };
    }
    const resp = await fetchJson("/api/scan-document", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: photo.imageBase64, mimeType: photo.mimeType }),
    });
    if (!resp.ok || resp.data?.ok === false) {
      return {
        kind: "error",
        tag: "Document OCR",
        summary: serverErrorMessage(resp, "Nu am putut scana documentul."),
      };
    }
    const data = resp.data || {};
    const lines = [
      data.companyName ? `Firmă: ${data.companyName}` : "",
      data.cui ? `CUI: ${data.cui}` : "",
      data.iban ? `IBAN: ${data.iban}` : "",
      typeof data.totalRon === "number" ? `Total: ${data.totalRon} RON` : "",
      data.issueDate ? `Data: ${data.issueDate}` : "",
      data.confidenceLabel ? `Încredere OCR: ${data.confidenceLabel}` : "",
      data.rawText ? `Text extras:\n${clip(data.rawText, 1200)}` : "",
    ].filter(Boolean);
    if (lines.length === 0) {
      return { kind: "empty", tag: "Document OCR", summary: "Nu am detectat date sau text lizibil în imagine." };
    }
    return {
      kind: "data",
      tag: "Document OCR",
      summary: "Am extras datele vizibile din document.",
      dataText: lines.join("\n"),
    };
  }

  if (act.type === "decision_check") {
    const input = String(act.input || act.value || "").trim();
    const questions = act.questions && typeof act.questions === "object" && !Array.isArray(act.questions)
      ? act.questions
      : null;
    if (!input || !questions || Object.keys(questions).length === 0) {
      return {
        kind: "missing_input",
        tag: "Decizii",
        summary: "Îmi lipsesc textul de analizat sau întrebările exacte pentru evaluarea deciziei.",
        directMessage: "Spune-mi textul/situația și întrebările exacte pe care vrei să le evaluez — nu inventez întrebări.",
      };
    }
    const resp = await fetchJson("/api/decisions/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input, questions }),
    });
    if (!resp.ok || resp.data?.ok === false) {
      return {
        kind: "error",
        tag: "Decizii",
        summary: serverErrorMessage(resp, "Nu am putut evalua decizia."),
      };
    }
    return {
      kind: "data",
      tag: "Decizii",
      summary: "Evaluarea deciziei a fost finalizată.",
      dataText: clip(JSON.stringify(resp.data, null, 2), 2000),
    };
  }

  if (act.type === "protein_find") {
    const uniprotId = String(act.uniprotId || act.query || act.title || act.value || "").trim();
    if (!uniprotId) {
      return {
        kind: "missing_input",
        tag: "AlphaFold",
        summary: "Îmi lipsește codul UniProt al proteinei.",
        directMessage: "Spune-mi codul UniProt al proteinei (de exemplu P00533) ca să caut structura în AlphaFold.",
      };
    }
    const resp = await fetchJson("/api/integrations/alpha/alphafold", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uniprotId }),
    });
    if (!resp.ok || resp.data?.ok === false) {
      return {
        kind: "error",
        tag: "AlphaFold",
        summary: serverErrorMessage(resp, "Nu am putut consulta AlphaFold DB."),
      };
    }
    if (!resp.data?.result) {
      return { kind: "empty", tag: "AlphaFold", summary: `Nu există date AlphaFold pentru ${uniprotId}.` };
    }
    return {
      kind: "data",
      tag: "AlphaFold",
      summary: `Date AlphaFold pentru ${uniprotId}.`,
      dataText: clip(JSON.stringify(resp.data.result, null, 2), 1800),
    };
  }

  if (act.type === "briefing_read") {
    const resp = await fetchJson("/api/integrations/executive/briefing", { method: "GET" });
    if (!resp.ok || resp.data?.ok === false) {
      return {
        kind: "error",
        tag: "Briefing executiv",
        summary: serverErrorMessage(resp, "Nu am putut citi briefingul executiv."),
      };
    }
    const briefing = resp.data?.briefing ?? resp.data;
    if (!briefing || (typeof briefing === "object" && Object.keys(briefing).length === 0)) {
      return { kind: "empty", tag: "Briefing executiv", summary: "Nu există date de briefing disponibile acum." };
    }
    return {
      kind: "data",
      tag: "Briefing executiv",
      summary: "Am citit briefingul executiv.",
      dataText: clip(typeof briefing === "string" ? briefing : JSON.stringify(briefing, null, 2), 2200),
    };
  }

  if (act.type === "report_make") {
    const type = act.reportType || "operational";
    const resp = await fetchJson("/api/integrations/executive/reports/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
    if (!resp.ok || resp.data?.ok === false) {
      return {
        kind: "error",
        tag: "Raport ciornă",
        summary: serverErrorMessage(resp, "Nu am putut genera ciorna raportului."),
      };
    }
    const report = resp.data?.report;
    if (!report) {
      return { kind: "empty", tag: "Raport ciornă", summary: "Serverul nu a returnat niciun raport." };
    }
    return {
      kind: "data",
      tag: "Raport ciornă",
      summary: `Am creat ciorna raportului „${report.title || report.id}” (nu a fost trimis).`,
      dataText: clip(`ID: ${report.id}\nTip: ${report.type}\nTitlu: ${report.title}\n\n${report.content || ""}`, 2200),
    };
  }

  if (act.type === "campaign_draft") {
    const title = String(act.title || "").trim();
    const keyMessage = String(act.keyMessage || act.value || "").trim();
    if (!title || !keyMessage) {
      return {
        kind: "missing_input",
        tag: "Campanie ciornă",
        summary: "Îmi lipsesc titlul campaniei sau mesajul cheie.",
        directMessage: "Spune-mi titlul campaniei și mesajul cheie ca să pot crea ciorna (nu se publică automat).",
      };
    }
    const resp = await fetchJson("/api/integrations/marketing/generate-campaign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        keyMessage,
        targetAudience: act.targetAudience || undefined,
        platform: act.platform || undefined,
      }),
    });
    if (!resp.ok || resp.data?.ok === false) {
      return {
        kind: "error",
        tag: "Campanie ciornă",
        summary: serverErrorMessage(resp, "Nu am putut genera ciorna campaniei."),
      };
    }
    const c = resp.data?.campaign;
    if (!c) {
      return { kind: "empty", tag: "Campanie ciornă", summary: "Serverul nu a returnat nicio ciornă de campanie." };
    }
    return {
      kind: "data",
      tag: "Campanie ciornă",
      summary: `Am creat ciorna campaniei „${c.title || title}” (status: DRAFT, nu a fost publicată).`,
      dataText: clip(`ID: ${c.id}\nTitlu: ${c.title}\nPlatformă: ${c.platform || "-"}\n\n${c.content || ""}`, 2000),
    };
  }

  if (act.type === "efactura_list") {
    const resp = await fetchJson("/api/integrations/efactura/status", { method: "GET" });
    if (!resp.ok || resp.data?.ok === false) {
      return {
        kind: "error",
        tag: "e-Factura",
        summary: serverErrorMessage(resp, "Nu am putut citi lista e-Factura."),
      };
    }
    const records = Array.isArray(resp.data?.records) ? resp.data.records : [];
    if (records.length === 0) {
      return {
        kind: "empty",
        tag: "e-Factura",
        summary: "Nu există înregistrări e-Factura salvate acum.",
        directMessage: "Nu am găsit nicio înregistrare în e-Factura acum.",
      };
    }
    return {
      kind: "data",
      tag: "e-Factura",
      summary: `Am găsit ${records.length} înregistrări e-Factura.`,
      dataText: clip(JSON.stringify(records.slice(0, 20), null, 2), 2000),
    };
  }

  if (act.type === "self_heal_analyze") {
    checkDailySelfHeal();
    const list = selfHealJournal.get();
    const unresolved = list.filter((e) => !e.resolved);
    return {
      kind: "data",
      tag: "Autovindecare",
      summary: `Am analizat jurnalul de autovindecare. Total erori: ${list.length}, nerezolvate: ${unresolved.length}.`,
      dataText: clip(JSON.stringify(unresolved.slice(0, 15), null, 2), 2000),
    };
  }

  if (act.type === "jules_preview") {
    const prompt = String(act.prompt || act.value || act.title || "").trim();
    if (!prompt) {
      return {
        kind: "missing_input",
        tag: "Jules Preview",
        summary: "Îmi lipsește descrierea modificării pentru Jules.",
        directMessage: "Spune-mi ce modificare vrei să previzualizez în cod (nu scriu nimic fără aprobarea ta).",
      };
    }
    const planResp = await fetchJson("/api/integrations/jules/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, subdir: act.subdir || undefined }),
    });
    if (!planResp.ok || planResp.data?.ok === false || !planResp.data?.plan) {
      return {
        kind: "error",
        tag: "Jules Preview",
        summary: serverErrorMessage(planResp, "Nu am putut crea planul Jules."),
      };
    }
    const plan = planResp.data.plan;
    const filesToInspect = Array.isArray(plan.filesToInspect) ? plan.filesToInspect : [];
    const targetFile = String(act.filePath || filesToInspect[0] || "").trim() || undefined;
    const prevResp = await fetchJson("/api/integrations/jules/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        filePath: targetFile,
        filesToInspect,
        planId: plan.id,
      }),
    });
    if (!prevResp.ok || prevResp.data?.ok === false || !prevResp.data?.preview) {
      return {
        kind: "error",
        tag: "Jules Preview",
        summary: serverErrorMessage(prevResp, "Nu am putut genera previzualizarea Jules."),
      };
    }
    const p = prevResp.data.preview;
    const previewRecord: StoredJulesPreview = {
      previewId: String(p.id || ""),
      filePath: String(p.filePath || targetFile || "fișier nespecificat"),
      before: String(p.before ?? ""),
      after: String(p.after ?? ""),
      planId: String(plan.id || ""),
      title: String(plan.title || act.title || ""),
      repo: String(act.repo || DEFAULT_JULES_REPO).trim(),
      applied: false,
    };
    deps.onPreviewCreated?.(previewRecord);
    const diff = computeUnifiedLineDiff(previewRecord.before, previewRecord.after, 3);
    const summaryText = [
      `ID previzualizare: ${previewRecord.previewId}`,
      `Fișier: ${previewRecord.filePath}`,
      `Linii adăugate: +${diff.addedCount} · Linii șterse: -${diff.removedCount}`,
      `(Diferența completă cu 3 linii de context este afișată direct utilizatorului în conversație. Nu am scris nimic în fișier.)`,
    ].join("\n");
    return {
      kind: "data",
      tag: "Jules Preview",
      summary: `Previzualizare Jules pentru „${previewRecord.filePath}” (+${diff.addedCount} / -${diff.removedCount} linii, fără scriere).`,
      dataText: summaryText,
      codeDiff: {
        previewId: previewRecord.previewId,
        filePath: previewRecord.filePath,
        addedCount: diff.addedCount,
        removedCount: diff.removedCount,
        diffText: diff.diffText,
        isLong: diff.isLong,
      },
    };
  }

  return {
    kind: "error",
    tag: String(act.type || "unealtă"),
    summary: `Acțiunea „${String(act.type || "")}” nu este o unealtă Stage 2 recunoscută.`,
  };
}

export async function prepareStage2ConfirmAction(
  act: AgentAction,
  deps: Stage2Deps = {}
): Promise<Stage2PrepareResult> {
  const fetchJson = deps.fetchJson || defaultFetchJson;

  if (act.type === "report_send") {
    const channel = act.channel;
    if (!channel) {
      return {
        status: "missing_input",
        message: "Spune-mi pe ce canal vrei să trimit raportul (telegram, slack sau webhook).",
      };
    }
    const resp = await fetchJson("/api/integrations/executive/reports", { method: "GET" });
    if (!resp.ok || resp.data?.ok === false) {
      return { status: "error", message: serverErrorMessage(resp, "Nu am putut citi lista de rapoarte.") };
    }
    const reports: any[] = Array.isArray(resp.data?.reports) ? resp.data.reports : [];
    if (reports.length === 0) {
      return { status: "empty", message: "Nu există rapoarte generate de trimis." };
    }
    const queryText = String(act.reportId || act.title || act.query || "").trim();
    const matches = findMatches(reports, act.reportId || "", act.title || act.query || "", (r) => r.title || r.id || "");
    if (!queryText && reports.length > 1) {
      const missing = formatMissingSelectionMessage(
        reports,
        (r) => `${r.title || r.id} (${r.type || "raport"})`,
        "raport",
        "îl trimit"
      );
      return { status: "ambiguous", candidates: missing.candidates, message: missing.message };
    }
    if (matches.length === 0) {
      return {
        status: "empty",
        message: queryText
          ? `Nu am găsit raportul „${queryText}”.`
          : "Nu am putut identifica raportul de trimis.",
      };
    }
    if (matches.length > 1) {
      const candidates = matches.slice(0, 5).map((r) => `${r.title || r.id} (${r.type || "raport"})`);
      return {
        status: "ambiguous",
        candidates,
        message: `Am găsit mai multe rapoarte potrivite: ${candidates.join("; ")}. Care vrei să îl trimit?`,
      };
    }
    const chosen = matches[0]!;
    if (isCustomRecipientRequested(act.recipient, act.to, channel)) {
      const dest = channelDestinationLabel(channel);
      return {
        status: "ambiguous",
        candidates: [dest],
        message: `Pe acest canal nu se poate trimite către persoana cerută; serverul trimite doar ${dest}. Vrei să trimit acolo?`,
      };
    }
    return {
      status: "ready",
      action: {
        ...act,
        reportId: String(chosen.id),
        title: String(chosen.title || chosen.id),
        channel,
        recipient: undefined,
        to: undefined,
      },
    };
  }

  if (act.type === "campaign_publish") {
    const channel = act.channel;
    if (!channel) {
      return {
        status: "missing_input",
        message: "Spune-mi pe ce canal vrei să public campania (telegram, slack sau webhook).",
      };
    }
    const resp = await fetchJson("/api/integrations/marketing/campaigns", { method: "GET" });
    if (!resp.ok || resp.data?.ok === false) {
      return { status: "error", message: serverErrorMessage(resp, "Nu am putut citi lista de campanii.") };
    }
    const campaigns: any[] = Array.isArray(resp.data?.campaigns) ? resp.data.campaigns : [];
    if (campaigns.length === 0) {
      return { status: "empty", message: "Nu există campanii salvate de publicat." };
    }
    const queryText = String(act.campaignId || act.title || act.query || "").trim();
    const matches = findMatches(campaigns, act.campaignId || "", act.title || act.query || "", (c) => c.title || c.id || "");
    if (!queryText && campaigns.length > 1) {
      const missing = formatMissingSelectionMessage(
        campaigns,
        (c) => `${c.title || c.id} (${c.status || "ciornă"})`,
        "campanie",
        "o public"
      );
      return { status: "ambiguous", candidates: missing.candidates, message: missing.message };
    }
    if (matches.length === 0) {
      return {
        status: "empty",
        message: queryText
          ? `Nu am găsit campania „${queryText}”.`
          : "Nu am putut identifica campania de publicat.",
      };
    }
    if (matches.length > 1) {
      const candidates = matches.slice(0, 5).map((c) => `${c.title || c.id} (${c.status || "ciornă"})`);
      return {
        status: "ambiguous",
        candidates,
        message: `Am găsit mai multe campanii potrivite: ${candidates.join("; ")}. Care vrei să o public?`,
      };
    }
    const chosen = matches[0]!;
    if (isCustomRecipientRequested(act.recipient, act.to, channel)) {
      const dest = channelDestinationLabel(channel);
      return {
        status: "ambiguous",
        candidates: [dest],
        message: `Pe acest canal nu se poate trimite către persoana cerută; serverul trimite doar ${dest}. Vrei să public acolo?`,
      };
    }
    return {
      status: "ready",
      action: {
        ...act,
        campaignId: String(chosen.id),
        title: String(chosen.title || chosen.id),
        channel,
        recipient: undefined,
        to: undefined,
      },
    };
  }

  if (act.type === "flow_run") {
    const resp = await fetchJson("/api/integrations/automation-flows/status", { method: "GET" });
    if (!resp.ok || resp.data?.ok === false) {
      return { status: "error", message: serverErrorMessage(resp, "Nu am putut citi automatizările.") };
    }
    const flows: any[] = Array.isArray(resp.data?.flows) ? resp.data.flows : [];
    if (flows.length === 0) {
      return { status: "empty", message: "Nu există automatizări definite acum." };
    }
    const queryText = String(act.flowId || act.title || act.query || "").trim();
    const matches = findMatches(flows, act.flowId || "", act.title || act.query || "", (f) => f.name || f.title || f.id || "");
    if (!queryText && flows.length > 1) {
      const missing = formatMissingSelectionMessage(
        flows,
        (f) => `${f.name || f.title || f.id}`,
        "automatizare",
        "o pornesc"
      );
      return { status: "ambiguous", candidates: missing.candidates, message: missing.message };
    }
    if (matches.length === 0) {
      return {
        status: "empty",
        message: queryText
          ? `Nu am găsit automatizarea „${queryText}”.`
          : "Nu am putut identifica automatizarea de pornit.",
      };
    }
    if (matches.length > 1) {
      const candidates = matches.slice(0, 5).map((f) => `${f.name || f.title || f.id}`);
      return {
        status: "ambiguous",
        candidates,
        message: `Am găsit mai multe automatizări potrivite: ${candidates.join("; ")}. Care vrei să o pornesc?`,
      };
    }
    const chosen = matches[0]!;
    return {
      status: "ready",
      action: {
        ...act,
        flowId: String(chosen.id),
        title: String(chosen.name || chosen.title || chosen.id),
        flowSummary: describeFlowSummary(chosen),
      },
    };
  }

  if (act.type === "scene_run") {
    const resp = await fetchJson("/api/integrations/open-ecosystem/smarthome/status", { method: "GET" });
    if (!resp.ok || resp.data?.ok === false) {
      return { status: "error", message: serverErrorMessage(resp, "Nu am putut citi scenele din casă.") };
    }
    const scenes: any[] = Array.isArray(resp.data?.scenes) ? resp.data.scenes : [];
    if (scenes.length === 0) {
      return { status: "empty", message: "Nu există scene configurate în casă." };
    }
    const queryText = String(act.sceneId || act.title || act.query || "").trim();
    const matches = findMatches(scenes, act.sceneId || "", act.title || act.query || "", (s) => s.name || s.id || "");
    if (!queryText && scenes.length > 1) {
      const missing = formatMissingSelectionMessage(
        scenes,
        (s) => `${s.name || s.id}`,
        "scenă",
        "o pornesc"
      );
      return { status: "ambiguous", candidates: missing.candidates, message: missing.message };
    }
    if (matches.length === 0) {
      return {
        status: "empty",
        message: queryText
          ? `Nu am găsit scena „${queryText}”.`
          : "Nu am putut identifica scena de pornit.",
      };
    }
    if (matches.length > 1) {
      const candidates = matches.slice(0, 5).map((s) => `${s.name || s.id}`);
      return {
        status: "ambiguous",
        candidates,
        message: `Am găsit mai multe scene potrivite: ${candidates.join("; ")}. Care vrei să o pornesc?`,
      };
    }
    const chosen = matches[0]!;
    return {
      status: "ready",
      action: {
        ...act,
        sceneId: String(chosen.id),
        title: String(chosen.name || chosen.id),
        sceneDevices: describeSceneDevices(chosen),
      },
    };
  }

  if (act.type === "jules_apply") {
    const active = deps.activePreview;
    if (!active || !active.previewId) {
      return {
        status: "missing_input",
        message: "Refuzat: nu există o previzualizare Jules activă. Cere întâi previzualizarea (jules_preview).",
      };
    }
    if (act.previewId && act.previewId !== active.previewId) {
      return {
        status: "missing_input",
        message: `Refuzat: ID-ul ${act.previewId} nu corespunde ultimei previzualizări arătate (${active.previewId}).`,
      };
    }
    const repo = String(act.repo || active.repo || DEFAULT_JULES_REPO).trim();
    return {
      status: "ready",
      action: {
        ...act,
        previewId: active.previewId,
        filePath: active.filePath,
        title: active.title || active.filePath,
        repo,
      },
    };
  }

  if (act.type === "jules_rollback") {
    const active = deps.activePreview;
    if (!active || !active.previewId) {
      return {
        status: "missing_input",
        message: "Refuzat: nu există o previzualizare sau aplicare Jules activă pentru rollback.",
      };
    }
    if (act.previewId && act.previewId !== active.previewId) {
      return {
        status: "missing_input",
        message: `Refuzat: ID-ul ${act.previewId} nu corespunde ultimei previzualizări/aplicări (${active.previewId}).`,
      };
    }
    return {
      status: "ready",
      action: {
        ...act,
        previewId: active.previewId,
        filePath: active.filePath,
        title: active.title || active.filePath,
      },
    };
  }

  return { status: "error", message: `Acțiunea „${String(act.type || "")}” nu suportă pregătire pentru confirmare.` };
}

export function runConfirmedStage2WriteAction(
  act: AgentAction,
  deps: Stage2Deps = {}
): ConfirmedStage2WriteExecution {
  const fetchJson = deps.fetchJson || defaultFetchJson;

  if (act.type === "report_send") {
    const id = String(act.reportId || "").trim();
    const channel = String(act.channel || "").trim();
    const title = String(act.title || id || "raport");
    const dest = channelDestinationLabel(channel);
    return {
      pendingLabel: `Trimit raportul „${title}” ${dest}`,
      failedPrefix: `Nu am putut trimite raportul „${title}”`,
      journalKey: "report_send",
      journalDetail: `${title} -> ${channel} (${dest})`,
      work: (async () => {
        if (!id || !channel) throw new Error("Lipsesc raportul sau canalul de trimitere.");
        const resp = await fetchJson(`/api/integrations/executive/reports/${encodeURIComponent(id)}/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel }),
        });
        if (!resp.ok || resp.data?.ok === false) {
          throw new Error(serverErrorMessage(resp, "Serverul nu a confirmat trimiterea raportului."));
        }
        return `Făcut: raportul „${title}” a fost trimis ${dest}.`;
      })(),
    };
  }

  if (act.type === "campaign_publish") {
    const id = String(act.campaignId || "").trim();
    const channel = String(act.channel || "").trim();
    const title = String(act.title || id || "campanie");
    const dest = channelDestinationLabel(channel);
    return {
      pendingLabel: `Public campania „${title}” ${dest}`,
      failedPrefix: `Nu am putut publica campania „${title}”`,
      journalKey: "campaign_publish",
      journalDetail: `${title} -> ${channel} (${dest})`,
      work: (async () => {
        if (!id || !channel) throw new Error("Lipsesc campania sau canalul de publicare.");
        const resp = await fetchJson(`/api/integrations/marketing/campaigns/${encodeURIComponent(id)}/publish`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel }),
        });
        if (!resp.ok || resp.data?.ok === false) {
          throw new Error(serverErrorMessage(resp, "Serverul nu a confirmat publicarea campaniei."));
        }
        return `Făcut: campania „${title}” a fost publicată ${dest}.`;
      })(),
    };
  }

  if (act.type === "flow_run") {
    const id = String(act.flowId || "").trim();
    const title = String(act.title || id || "automatizare");
    return {
      pendingLabel: `Pornesc automatizarea „${title}”`,
      failedPrefix: `Nu am putut porni automatizarea „${title}”`,
      journalKey: "flow_run",
      journalDetail: title,
      work: (async () => {
        if (!id) throw new Error("Lipsește identificatorul automatizării.");
        const resp = await fetchJson(`/api/integrations/automation-flows/flows/${encodeURIComponent(id)}/run`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (!resp.ok || resp.data?.ok === false) {
          throw new Error(serverErrorMessage(resp, "Serverul nu a confirmat pornirea automatizării."));
        }
        const run = resp.data?.run;
        const runStatus = String(run?.status || "").trim().toLowerCase();
        const steps: any[] = Array.isArray(run?.steps) ? run.steps : [];
        const problemSteps = steps
          .filter((s) => s?.status && s.status !== "success")
          .map((s) => `${s.stepName || s.action || "pas"}: ${s.summary || s.status}`);

        if (runStatus === "success") {
          return `Făcut: automatizarea „${title}” a fost rulată cu succes.`;
        }
        if (runStatus === "partial") {
          const detail =
            problemSteps.length > 0
              ? ` Pași cu probleme: ${problemSteps.join("; ")}.`
              : " Unii pași nu au reușit.";
          return `Făcut parțial: automatizarea „${title}”.${detail}`;
        }
        const reason =
          problemSteps.length > 0
            ? problemSteps.join("; ")
            : `starea raportată de server este „${run?.status || "necunoscută"}”`;
        throw new Error(`Automatizarea „${title}” nu a reușit (${reason}).`);
      })(),
    };
  }

  if (act.type === "scene_run") {
    const id = String(act.sceneId || "").trim();
    const title = String(act.title || id || "scenă");
    return {
      pendingLabel: `Pornesc scena „${title}”`,
      failedPrefix: `Nu am putut porni scena „${title}”`,
      journalKey: "scene_run",
      journalDetail: title,
      work: (async () => {
        if (!id) throw new Error("Lipsește identificatorul scenei.");
        const resp = await fetchJson(`/api/integrations/open-ecosystem/smarthome/scenes/${encodeURIComponent(id)}/run`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (!resp.ok || resp.data?.ok === false) {
          throw new Error(serverErrorMessage(resp, "Serverul nu a confirmat rularea scenei."));
        }
        return `Făcut: scena „${title}” a fost pornită.`;
      })(),
    };
  }

  if (act.type === "self_heal_apply") {
    const repairId = String(act.repairId || act.value || "").trim();
    return {
      pendingLabel: `Aplic reparația ${repairId}`,
      failedPrefix: `Nu am putut aplica reparația ${repairId}`,
      journalKey: "self_heal_apply",
      journalDetail: repairId,
      work: (async () => {
        const items = selfHealJournal.get();
        const entry = items.find((e) => e.repair && (e.repair.repairId === repairId || e.id === repairId));
        if (!entry || !entry.repair) {
          throw new Error("Nu am găsit reparația specificată în jurnal.");
        }
        entry.repair.applied = true;
        entry.resolved = true;
        selfHealJournal.set([...items]);
        return `Făcut: reparația pentru „${entry.text.slice(0, 40)}” a fost aplicată cu succes (cu confirmarea „da”).`;
      })(),
    };
  }

  if (act.type === "self_heal_rollback") {
    const repairId = String(act.repairId || act.value || "").trim();
    return {
      pendingLabel: `Dau înapoi (rollback) reparația ${repairId}`,
      failedPrefix: `Nu am putut da înapoi reparația ${repairId}`,
      journalKey: "self_heal_rollback",
      journalDetail: repairId,
      work: (async () => {
        const items = selfHealJournal.get();
        const entry = items.find((e) => e.repair && (e.repair.repairId === repairId || e.id === repairId));
        if (!entry || !entry.repair) {
          throw new Error("Nu am găsit reparația pentru rollback în jurnal.");
        }
        entry.repair.applied = false;
        entry.repair.rolledBack = true;
        entry.resolved = false;
        selfHealJournal.set([...items]);
        return `Făcut: reparația a fost dată înapoi (rollback) cu succes.`;
      })(),
    };
  }

  if (act.type === "jules_apply") {
    const previewId = String(act.previewId || "").trim();
    const active = deps.activePreview;
    const filePath = String(act.filePath || active?.filePath || "").trim();
    const repo = String(act.repo || active?.repo || DEFAULT_JULES_REPO).trim();
    const title = String(act.title || filePath || previewId);
    const preferGithubPr = Boolean(deps.isProduction);
    return {
      pendingLabel: preferGithubPr
        ? `Deschid Pull Request Jules în ${repo} pentru „${filePath || previewId}”`
        : `Aplic modificarea Jules pentru „${filePath || previewId}”`,
      failedPrefix: `Nu am putut aplica modificarea Jules pentru „${filePath || previewId}”`,
      journalKey: "jules_apply",
      journalDetail: `${previewId} (${filePath}) -> ${repo}`,
      work: (async () => {
        if (!previewId || !active || active.previewId !== previewId) {
          throw new Error("Refuzat: nu există o previzualizare Jules activă corespunzătoare.");
        }
        const runGithubPr = async () => {
          if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
            throw new Error(
              `Repository-ul GitHub nu este valid (format owner/repo). Implicit: ${DEFAULT_JULES_REPO}.`
            );
          }
          const prResp = await fetchJson("/api/integrations/jules/github-pr", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ previewId, repo, title: `Jules: ${title}` }),
          });
          if (!prResp.ok || prResp.data?.ok === false) {
            throw new Error(serverErrorMessage(prResp, "Nu am putut crea Pull Request-ul pe GitHub."));
          }
          deps.onPreviewApplied?.(previewId);
          const prUrl = prResp.data?.pr?.url || prResp.data?.url || "";
          return `Făcut: am deschis Pull Request Jules în ${repo} pentru „${filePath}”${prUrl ? ` (${prUrl})` : ""}.`;
        };
        if (preferGithubPr) {
          return runGithubPr();
        }
        const resp = await fetchJson("/api/integrations/jules/apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ previewId }),
        });
        if (resp.status === 409) {
          const code = String(resp.data?.code || "").trim();
          if (code === "JULES_PRODUCTION_READONLY") {
            return runGithubPr();
          }
          if (code === "JULES_PREVIEW_STALE") {
            throw new Error("Fișierul s-a schimbat între timp, cere o previzualizare nouă.");
          }
          throw new Error(serverErrorMessage(resp, "Aplicarea a fost refuzată de server."));
        }
        if (!resp.ok || resp.data?.ok === false) {
          throw new Error(serverErrorMessage(resp, "Serverul nu a confirmat aplicarea modificării Jules."));
        }
        deps.onPreviewApplied?.(previewId);
        return `Făcut: modificarea Jules pentru „${filePath}” a fost aplicată.`;
      })(),
    };
  }

  if (act.type === "jules_rollback") {
    const previewId = String(act.previewId || "").trim();
    const active = deps.activePreview;
    const filePath = String(act.filePath || active?.filePath || "").trim();
    return {
      pendingLabel: `Anulez modificarea Jules pentru „${filePath || previewId}”`,
      failedPrefix: `Nu am putut anula modificarea Jules pentru „${filePath || previewId}”`,
      journalKey: "jules_rollback",
      journalDetail: `${previewId} (${filePath})`,
      work: (async () => {
        if (!previewId || !active || active.previewId !== previewId) {
          throw new Error("Refuzat: nu există o previzualizare/aplicare Jules activă pentru rollback.");
        }
        const resp = await fetchJson("/api/integrations/jules/rollback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ previewId }),
        });
        if (!resp.ok || resp.data?.ok === false) {
          throw new Error(serverErrorMessage(resp, "Serverul nu a confirmat rollback-ul Jules."));
        }
        deps.onPreviewRolledBack?.(previewId);
        return `Făcut: modificarea Jules pentru „${filePath}” a fost anulată (rollback).`;
      })(),
    };
  }

  return {
    pendingLabel: String(act.type || "acțiune"),
    failedPrefix: "Acțiunea a eșuat",
    journalKey: "stage2_unknown",
    journalDetail: String(act.type || ""),
    work: Promise.reject(new Error(`Acțiunea „${String(act.type || "")}” nu este suportată.`)),
  };
}
