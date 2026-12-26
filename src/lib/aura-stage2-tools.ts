/**
 * Etapa 2: leagă uneltele existente din server de Aura (fără rute paralele).
 * Toate apelurile trec prin rutele existente (cu Cost Guard și protecțiile Jules intacte).
 */
import type { AgentAction } from "./agent-types";
import type { AuraReadToolOutcome } from "./aura-google-tools";
import { apiFetch } from "./access-key";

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

export type Stage2ReadOutcome =
  | AuraReadToolOutcome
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
]);

export const STAGE2_CONFIRM_ACTION_TYPES: ReadonlySet<string> = new Set([
  "report_send",
  "campaign_publish",
  "flow_run",
  "scene_run",
  "jules_apply",
  "jules_rollback",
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
      repo: act.repo ? String(act.repo).trim() : undefined,
      applied: false,
    };
    deps.onPreviewCreated?.(previewRecord);
    const dataText = [
      `ID previzualizare: ${previewRecord.previewId}`,
      `Fișier: ${previewRecord.filePath}`,
      `--- ÎNAINTE ---`,
      clip(previewRecord.before || "(gol)", 800),
      `--- DUPĂ ---`,
      clip(previewRecord.after || "(gol)", 800),
      `(Nu am scris nimic în fișier. Pentru aplicare, spune explicit să aplic previzualizarea ${previewRecord.previewId}.)`,
    ].join("\n");
    return {
      kind: "data",
      tag: "Jules Preview",
      summary: `Previzualizare Jules pregătită pentru „${previewRecord.filePath}” (fără scriere).`,
      dataText,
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
    const matches = findMatches(reports, act.reportId || "", act.title || act.query || "", (r) => r.title || r.id || "");
    if (matches.length === 0) {
      return {
        status: "empty",
        message: `Nu am găsit raportul „${act.title || act.reportId || act.query || ""}”.`,
      };
    }
    if (matches.length > 1) {
      const candidates = matches.map((r) => `${r.title || r.id} (${r.type || "raport"})`);
      return {
        status: "ambiguous",
        candidates,
        message: `Am găsit mai multe rapoarte potrivite: ${candidates.join("; ")}. Care vrei să îl trimit?`,
      };
    }
    const chosen = matches[0]!;
    return {
      status: "ready",
      action: {
        ...act,
        reportId: String(chosen.id),
        title: String(chosen.title || chosen.id),
        channel,
        recipient: String(act.recipient || act.to || channel),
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
    const matches = findMatches(campaigns, act.campaignId || "", act.title || act.query || "", (c) => c.title || c.id || "");
    if (matches.length === 0) {
      return {
        status: "empty",
        message: `Nu am găsit campania „${act.title || act.campaignId || act.query || ""}”.`,
      };
    }
    if (matches.length > 1) {
      const candidates = matches.map((c) => `${c.title || c.id} (${c.status || "ciornă"})`);
      return {
        status: "ambiguous",
        candidates,
        message: `Am găsit mai multe campanii potrivite: ${candidates.join("; ")}. Care vrei să o public?`,
      };
    }
    const chosen = matches[0]!;
    return {
      status: "ready",
      action: {
        ...act,
        campaignId: String(chosen.id),
        title: String(chosen.title || chosen.id),
        channel,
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
    const matches = findMatches(flows, act.flowId || "", act.title || act.query || "", (f) => f.name || f.title || f.id || "");
    if (matches.length === 0) {
      return {
        status: "empty",
        message: `Nu am găsit automatizarea „${act.title || act.flowId || act.query || ""}”.`,
      };
    }
    if (matches.length > 1) {
      const candidates = matches.map((f) => `${f.name || f.title || f.id}`);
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
    const matches = findMatches(scenes, act.sceneId || "", act.title || act.query || "", (s) => s.name || s.id || "");
    if (matches.length === 0) {
      return {
        status: "empty",
        message: `Nu am găsit scena „${act.title || act.sceneId || act.query || ""}”.`,
      };
    }
    if (matches.length > 1) {
      const candidates = matches.map((s) => `${s.name || s.id}`);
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
    return {
      status: "ready",
      action: {
        ...act,
        previewId: active.previewId,
        filePath: active.filePath,
        title: active.title || active.filePath,
        repo: act.repo || active.repo,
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
    const rec = String(act.recipient || act.to || channel);
    return {
      pendingLabel: `Trimit raportul „${title}” pe ${channel} către ${rec}`,
      failedPrefix: `Nu am putut trimite raportul „${title}”`,
      journalKey: "report_send",
      journalDetail: `${title} -> ${channel} (${rec})`,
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
        return `Făcut: raportul „${title}” a fost trimis pe ${channel} către ${rec}.`;
      })(),
    };
  }

  if (act.type === "campaign_publish") {
    const id = String(act.campaignId || "").trim();
    const channel = String(act.channel || "").trim();
    const title = String(act.title || id || "campanie");
    return {
      pendingLabel: `Public campania „${title}” pe ${channel}`,
      failedPrefix: `Nu am putut publica campania „${title}”`,
      journalKey: "campaign_publish",
      journalDetail: `${title} -> ${channel}`,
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
        return `Făcut: campania „${title}” a fost publicată pe ${channel}.`;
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
        return `Făcut: automatizarea „${title}” a fost pornită.`;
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

  if (act.type === "jules_apply") {
    const previewId = String(act.previewId || "").trim();
    const active = deps.activePreview;
    const filePath = String(act.filePath || active?.filePath || "").trim();
    const repo = String(act.repo || active?.repo || "").trim();
    const title = String(act.title || filePath || previewId);
    const preferGithubPr = Boolean(deps.isProduction);
    return {
      pendingLabel: preferGithubPr
        ? `Deschid Pull Request Jules pentru „${filePath || previewId}”`
        : `Aplic modificarea Jules pentru „${filePath || previewId}”`,
      failedPrefix: `Nu am putut aplica modificarea Jules pentru „${filePath || previewId}”`,
      journalKey: "jules_apply",
      journalDetail: `${previewId} (${filePath})`,
      work: (async () => {
        if (!previewId || !active || active.previewId !== previewId) {
          throw new Error("Refuzat: nu există o previzualizare Jules activă corespunzătoare.");
        }
        const runGithubPr = async () => {
          if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
            throw new Error(
              "În aplicația publicată, Jules deschide Pull Request prin GitHub. Lipsește repository-ul în format owner/repo (ex: cont/proiect)."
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
          return `Făcut: am deschis Pull Request Jules pentru „${filePath}”${prUrl ? ` (${prUrl})` : ""}.`;
        };
        if (preferGithubPr) {
          return runGithubPr();
        }
        const resp = await fetchJson("/api/integrations/jules/apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ previewId }),
        });
        if (resp.status === 409 && /publicat|github-pr|pr/i.test(String(resp.data?.error || ""))) {
          return runGithubPr();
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
