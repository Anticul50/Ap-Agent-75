import crypto from "node:crypto";
import { Router, type Request, type Response } from "express";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { inspectWorkspaceRepository } from "../lib/repository-knowledge.server";
import { runGeminiInteraction } from "../lib/gemini-interactions.server";
import { durableFile } from "../lib/durable-data.server";
import { safeConnectorFetch } from "./ap-connector-universal";

const execAsync = promisify(exec);
export const julesRouter = Router();

export interface JulesTaskPlan {
  id: string;
  title: string;
  mode: "reconstructed_engine" | "github_integration";
  targetRepo?: string;
  filesToInspect: string[];
  plannedSteps: {
    step: number;
    title: string;
    description: string;
    type: "ast_inspection" | "code_modification" | "lint_verification" | "pr_review";
  }[];
  predictedDiffSnippet?: string;
  securityChecks: string[];
  createdAt: string;
  executionResult?: {
    success: boolean;
    modifiedFile?: string;
    diffApplied?: string;
    buildOutput?: string;
    error?: string;
    executedAt?: string;
    rolledBack?: boolean;
    prUrl?: string;
    prNumber?: number;
  };
}

interface PendingPreview {
  id: string;
  planId?: string;
  filePath: string;
  before: string;
  after: string;
  createdAt: string;
}

interface AppliedBackup {
  previewId: string;
  filePath: string;
  before: string;
  appliedAt: string;
}

let julesTasks: JulesTaskPlan[] = [];
const pendingPreviews = new Map<string, PendingPreview>();
const appliedBackups = new Map<string, AppliedBackup>();

const julesStore = durableFile("jules-tasks.json", {
  reload: loadTasksFromDisk,
});

function loadTasksFromDisk(): void {
  try {
    if (fs.existsSync(julesStore.path)) {
      const parsed = JSON.parse(fs.readFileSync(julesStore.path, "utf8"));
      if (Array.isArray(parsed)) julesTasks = parsed.slice(0, 50);
    }
  } catch {
    // ignore corrupt local cache
  }
}
loadTasksFromDisk();

function persistTasks(): void {
  julesStore.write(JSON.stringify(julesTasks.slice(0, 50), null, 2));
}

export function getJulesTasksSnapshot(): JulesTaskPlan[] {
  return [...julesTasks];
}

/**
 * Fișiere strict protejate pe care Jules NU are voie să le modifice niciodată:
 * - Sesiunea Gemini Live & voce
 * - Protecțiile & securitatea (access-guard, safe-fetch, security-cost-guard, durable-data, firebase)
 * - Costurile & ordinea modelelor (pricing.config, cost-ledger, budget, ai.server, hybrid-router)
 * - Propriul cod Jules (jules-router, JulesEngineeringPanel)
 */
const PROTECTED_FILE_PATTERN =
  /(access-guard|safe-fetch|safe-url|security-cost-guard|durable-data|firebase|secret|\.env|pricing\.config|cost-ledger|budget|ai\.server|hybrid-router|gemini-live|live-client|use-gemini-live|use-agent-voice|duplex-audio-gate|LiveVoiceModal|VoiceDiagnostics|voice-mode|voice-hybrid|server-base|jules-router|JulesEngineeringPanel|protected-baseline|action-policy|live-voice-guard|unified-mcp-router|pick-match|whatsapp-cloud|alphacode-browser-sandbox|(?:^|\/)server\.ts$|(?:^|\/)App\.tsx$)/i;

export function isPreviewStale(currentContent: string, previewBefore: string): boolean {
  const currentHash = crypto.createHash("sha256").update(currentContent, "utf8").digest("hex");
  const beforeHash = crypto.createHash("sha256").update(previewBefore, "utf8").digest("hex");
  return currentHash !== beforeHash;
}

export function registerPendingPreviewForTest(preview: PendingPreview): void {
  pendingPreviews.set(preview.id, preview);
}

export function safeResolveSrcFile(
  relPath: string
): { ok: true; rel: string; abs: string } | { ok: false; error: string } {
  const cleaned = String(relPath || "").replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!cleaned || cleaned.includes("..") || cleaned.includes("\0")) {
    return { ok: false, error: "Cale de fișier invalidă (path traversal blocat)." };
  }
  if (PROTECTED_FILE_PATTERN.test(cleaned)) {
    return {
      ok: false,
      error:
        "Fișier protejat: Jules nu poate modifica Gemini Live, protecțiile, costurile, ordinea modelelor sau propriul cod.",
    };
  }
  const srcRoot = path.resolve(process.cwd(), "src");
  const abs = path.resolve(process.cwd(), cleaned);
  if (!abs.startsWith(srcRoot + path.sep)) {
    return { ok: false, error: "Acces interzis: Jules poate modifica exclusiv fișiere din directorul src/." };
  }
  if (!/\.(ts|tsx|css)$/i.test(abs)) {
    return { ok: false, error: "Sunt permise doar fișiere sursă TypeScript/React/CSS (.ts, .tsx, .css)." };
  }
  return { ok: true, rel: path.relative(process.cwd(), abs).replace(/\\/g, "/"), abs };
}

/** Verificare obligatorie a cheii AP_ACCESS_KEY (în timp constant). */
export function requireJulesAccessKey(req: Request, res: Response): boolean {
  const expected = (process.env.AP_ACCESS_KEY || "").trim();
  if (!expected) {
    res.status(403).json({
      error:
        "Jules este blocat până configurezi AP_ACCESS_KEY în Settings → Secrets (necesar pentru modificări de cod și Pull Request-uri).",
    });
    return false;
  }
  const provided = String(req.get("x-ap-key") || "").trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (!provided || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: "Cheie de acces AP_ACCESS_KEY lipsă sau incorectă (antet x-ap-key)." });
    return false;
  }
  return true;
}

julesRouter.get("/status", async (_req, res) => {
  const hasGeminiKey = Boolean((process.env.GEMINI_API_KEY || "").trim());
  const githubConnected = Boolean((process.env.GITHUB_TOKEN || "").trim());
  const hasAccessKey = Boolean((process.env.AP_ACCESS_KEY || "").trim());
  const isPublished = process.env.NODE_ENV === "production";

  return res.json({
    ok: true,
    jules: {
      name: "Google Jules (Controlat de utilizator, cu previzualizare și PR)",
      summary:
        "Jules arată fișierul înainte și după, scrie doar după «Aplică», cere AP_ACCESS_KEY și trimite modificările pe GitHub exclusiv ca Pull Request.",
      recentTasksCount: julesTasks.length,
      requiresAccessKey: true,
      accessKeyConfigured: hasAccessKey,
      isPublished,
      modes: {
        github_integration: {
          available: true,
          status: githubConnected ? "connected" : "ready_for_credentials",
          description:
            "Creează ramură nouă și deschide Pull Request prin GITHUB_TOKEN (niciodată direct în main).",
          features: ["Branch izolat + Pull Request", "Niciodată commit direct în main", "Necesită AP_ACCESS_KEY"],
        },
        reconstructed_engine: {
          available: hasGeminiKey,
          status: hasGeminiKey ? "operational" : "missing_gemini_key",
          description:
            "Previzualizare înainte/după cu gemini-4-neon, scriere doar după «Aplică» și buton «Anulează modificarea».",
          features: [
            "Previzualizare înainte / după",
            "Scriere doar după confirmarea «Aplică»",
            "Rollback instant («Anulează modificarea»)",
            "Protejează Gemini Live, protecțiile, costurile și propriul cod",
          ],
        },
      },
    },
    history: julesTasks.slice(0, 10),
  });
});

julesRouter.post("/plan", async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim().slice(0, 2000);
    const mode = req.body?.mode === "github_integration" ? "github_integration" : "reconstructed_engine";
    const targetSubdirRaw = String(req.body?.subdir || "src").trim().replace(/[^a-zA-Z0-9_/-]/g, "");
    const targetSubdir = targetSubdirRaw.startsWith("src") ? targetSubdirRaw : "src";

    if (!prompt) {
      return res.status(400).json({ error: "Specificați cerința sau problema pentru Jules." });
    }

    const repoContext = await inspectWorkspaceRepository(process.cwd(), targetSubdir, 15).catch(() => ({
      rootDir: "src",
      analyzed: [],
      scannedCount: 0,
    }));

    const fileListSummary = repoContext.analyzed
      .slice(0, 12)
      .map((f) => `- ${f.path}: ${f.summary}`)
      .join("\n");

    const planPrompt = `Ești Jules, agentul de inginerie software.
Utilizatorul solicită următoarea sarcină de cod:
"${prompt}"

Context fișiere reale din depozit (${repoContext.rootDir}, ${repoContext.scannedCount} fișiere scanate):
${fileListSummary || "Proiect TypeScript/React pe Vite."}

Generează un plan tehnic real în limba română, alegând doar fișiere existente neprotejate din lista de mai sus.`;

    const aiResp = await runGeminiInteraction({
      model: "gemini-4-neon",
      input: planPrompt,
      taskId: "jules-plan",
      estimatedEur: 0.005,
      jsonSchema: {
        type: "object",
        properties: {
          title: { type: "string" },
          filesToInspect: { type: "array", items: { type: "string" } },
          plannedSteps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                step: { type: "integer" },
                title: { type: "string" },
                description: { type: "string" },
                type: { type: "string" },
              },
              required: ["step", "title", "description", "type"],
            },
          },
          predictedDiffSnippet: { type: "string" },
          securityChecks: { type: "array", items: { type: "string" } },
        },
        required: ["title", "filesToInspect", "plannedSteps", "securityChecks"],
      },
    });

    const parsed = JSON.parse(aiResp.text);

    const safeFiles = (Array.isArray(parsed.filesToInspect) ? parsed.filesToInspect : [])
      .map((f: unknown) => safeResolveSrcFile(String(f)))
      .filter((r: ReturnType<typeof safeResolveSrcFile>): r is { ok: true; rel: string; abs: string } => r.ok)
      .map((r: { ok: true; rel: string; abs: string }) => r.rel);

    const fallbackSafeFiles = repoContext.analyzed
      .map((f) => safeResolveSrcFile(f.path))
      .filter((r): r is { ok: true; rel: string; abs: string } => r.ok)
      .map((r) => r.rel)
      .slice(0, 2);

    const plan: JulesTaskPlan = {
      id: `jules-${Date.now()}`,
      title: String(parsed.title || prompt.slice(0, 80)),
      mode,
      filesToInspect: safeFiles.length > 0 ? safeFiles : fallbackSafeFiles,
      plannedSteps: Array.isArray(parsed.plannedSteps) ? parsed.plannedSteps : [],
      predictedDiffSnippet: parsed.predictedDiffSnippet || undefined,
      securityChecks: Array.isArray(parsed.securityChecks) ? parsed.securityChecks : [],
      createdAt: new Date().toISOString(),
    };

    julesTasks = [plan, ...julesTasks].slice(0, 50);
    persistTasks();

    return res.json({ ok: true, plan });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la planificarea sarcinii Jules." });
  }
});

/**
 * Pasul 1 OBLIGATORIU: Previzualizare (înapoi cu înainte și după, FĂRĂ a scrie pe disc).
 */
julesRouter.post("/preview", async (req, res) => {
  if (!requireJulesAccessKey(req, res)) return;
  try {
    const { prompt, filePath, filesToInspect, planId } = req.body || {};
    const cleanPrompt = String(prompt || "").trim().slice(0, 2500);
    if (!cleanPrompt) {
      return res.status(400).json({ error: "Lipsește cerința pentru previzualizare." });
    }

    const requestedFile =
      typeof filePath === "string" && filePath.trim()
        ? filePath.trim()
        : Array.isArray(filesToInspect) && filesToInspect.length > 0
        ? String(filesToInspect[0])
        : "";
    const resolved = safeResolveSrcFile(requestedFile);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    let before = "";
    try {
      before = await fsp.readFile(resolved.abs, "utf8");
    } catch {
      return res.status(404).json({ error: `Nu s-a putut citi fișierul țintă: ${resolved.rel}` });
    }
    if (before.length > 45_000) {
      return res.status(400).json({ error: "Fișierul depășește limita sigură de previzualizare (45 KB)." });
    }

    const fixPrompt = `Ești Jules. Modifică minim și curat fișierul de mai jos conform cerinței:
"${cleanPrompt}"
Fișier: ${resolved.rel}

Conținut complet actual:
${before}

Returnează DOAR codul TypeScript/React/CSS complet actualizat, fără blocuri markdown și fără explicații.`;

    const aiResp = await runGeminiInteraction({
      model: "gemini-4-neon",
      input: fixPrompt,
      taskId: "jules-preview",
      estimatedEur: 0.01,
    });

    const after = aiResp.text
      .replace(/^```(?:typescript|tsx|ts|css)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();

    if (!after || after.length < 20) {
      return res.status(502).json({ error: "Modelul a returnat un conținut invalid pentru fișier." });
    }

    const previewId = `prev-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const preview: PendingPreview = {
      id: previewId,
      planId: typeof planId === "string" ? planId : undefined,
      filePath: resolved.rel,
      before,
      after,
      createdAt: new Date().toISOString(),
    };
    pendingPreviews.set(previewId, preview);

    return res.json({
      ok: true,
      preview: {
        id: preview.id,
        filePath: preview.filePath,
        before: preview.before,
        after: preview.after,
        modelUsed: aiResp.model,
        createdAt: preview.createdAt,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la generarea previzualizării Jules." });
  }
});

/**
 * Pasul 2 OBLIGATORIU: Scrie pe disc DOAR după ce utilizatorul apasă „Aplică”.
 * În aplicația publicată (NODE_ENV=production), nu suprascrie fișiere local — indică crearea unui Pull Request.
 */
julesRouter.post("/apply", async (req, res) => {
  if (!requireJulesAccessKey(req, res)) return;
  try {
    const previewId = String(req.body?.previewId || "").trim();
    const preview = pendingPreviews.get(previewId);
    if (!preview) {
      return res.status(404).json({ error: "Previzualizarea nu există sau a expirat. Generează una nouă." });
    }
    const resolved = safeResolveSrcFile(preview.filePath);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    if (process.env.NODE_ENV === "production") {
      return res.status(409).json({
        code: "JULES_PRODUCTION_READONLY",
        error:
          "În aplicația publicată, Jules nu scrie direct pe server. Folosește butonul «Trimite ca Pull Request pe GitHub».",
      });
    }

    let currentContent: string;
    try {
      currentContent = await fsp.readFile(resolved.abs, "utf8");
    } catch {
      pendingPreviews.delete(preview.id);
      return res.status(409).json({
        code: "JULES_FILE_UNREADABLE",
        error: "Fișierul a fost șters sau nu mai poate fi citit după previzualizare. Generează o previzualizare nouă.",
      });
    }
    if (isPreviewStale(currentContent, preview.before)) {
      pendingPreviews.delete(preview.id);
      return res.status(409).json({
        code: "JULES_PREVIEW_STALE",
        error: "Fișierul s-a schimbat după previzualizare. Aplicarea a fost refuzată; generează o previzualizare nouă.",
      });
    }

    appliedBackups.set(preview.id, {
      previewId: preview.id,
      filePath: resolved.rel,
      before: preview.before,
      appliedAt: new Date().toISOString(),
    });

    await fsp.writeFile(resolved.abs, preview.after, "utf8");

    let buildOutput = "";
    let success = true;
    try {
      const { stdout, stderr } = await execAsync("npx tsc --noEmit", { cwd: process.cwd(), timeout: 60_000 });
      buildOutput = (stdout + "\n" + stderr).trim() || "tsc --noEmit a trecut fără erori.";
    } catch (tscErr: any) {
      success = false;
      buildOutput = ((tscErr?.stdout || "") + "\n" + (tscErr?.stderr || tscErr?.message || "")).trim();
      await fsp.writeFile(resolved.abs, preview.before, "utf8");
      appliedBackups.delete(preview.id);
    }

    const executionResult = {
      success,
      modifiedFile: resolved.rel,
      diffApplied: success
        ? `Modificat ${resolved.rel} și validat cu tsc --noEmit.`
        : `Modificare respinsă de tsc; ${resolved.rel} a fost restaurat automat.`,
      buildOutput: buildOutput.slice(0, 2000),
      error: success ? undefined : "Eroare TypeScript după aplicare. Fișierul a fost restaurat.",
      executedAt: new Date().toISOString(),
    };

    if (preview.planId) {
      julesTasks = julesTasks.map((t) => (t.id === preview.planId ? { ...t, executionResult } : t));
      persistTasks();
    }

    return res.json({
      ok: true,
      canRollback: success,
      previewId: preview.id,
      executionResult,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la aplicarea modificării." });
  }
});

/**
 * „Anulează modificarea”: restaurează exact conținutul de dinainte.
 */
julesRouter.post("/rollback", async (req, res) => {
  if (!requireJulesAccessKey(req, res)) return;
  try {
    const previewId = String(req.body?.previewId || "").trim();
    const backup = appliedBackups.get(previewId);
    if (!backup) {
      return res.status(404).json({ error: "Nu există nicio copie de restaurare pentru această modificare." });
    }
    const resolved = safeResolveSrcFile(backup.filePath);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    await fsp.writeFile(resolved.abs, backup.before, "utf8");
    appliedBackups.delete(previewId);

    return res.json({
      ok: true,
      restoredFile: resolved.rel,
      message: `Modificarea din ${resolved.rel} a fost anulată; fișierul a revenit la versiunea inițială.`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la anularea modificării." });
  }
});

/**
 * În aplicația publicată (sau la cerere), trimite modificarea ca Pull Request pe GitHub, NICIODATĂ direct în main.
 */
julesRouter.post("/github-pr", async (req, res) => {
  if (!requireJulesAccessKey(req, res)) return;
  try {
    const previewId = String(req.body?.previewId || "").trim();
    const repo = String(req.body?.repo || "").trim();
    const title = String(req.body?.title || "Actualizare propusă de Jules").trim().slice(0, 140);
    const preview = pendingPreviews.get(previewId);

    if (!preview) {
      return res.status(404).json({ error: "Lipsește previzualizarea pentru Pull Request." });
    }
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo)) {
      return res.status(400).json({ error: "Introdu depozitul GitHub în format owner/repo." });
    }

    const token = (process.env.GITHUB_TOKEN || "").trim();
    if (!token) {
      return res.status(403).json({
        error: "Lipsește GITHUB_TOKEN în Settings → Secrets. Configurează-l pentru a crea un Pull Request.",
      });
    }

    const resolved = safeResolveSrcFile(preview.filePath);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    };

    // 1. Află ramura implicită
    const repoResp = await safeConnectorFetch(`https://api.github.com/repos/${repo}`, { headers: ghHeaders });
    if (!repoResp.ok) {
      return res.status(502).json({ error: `GitHub API (repo) a răspuns cu HTTP ${repoResp.status}.` });
    }
    const repoData = (await repoResp.json()) as { default_branch?: string };
    const baseBranch = repoData.default_branch || "main";

    // 2. Citește SHA-ul ramurii de bază
    const refResp = await safeConnectorFetch(
      `https://api.github.com/repos/${repo}/git/ref/heads/${encodeURIComponent(baseBranch)}`,
      { headers: ghHeaders }
    );
    if (!refResp.ok) {
      return res.status(502).json({ error: `GitHub API (ref) a răspuns cu HTTP ${refResp.status}.` });
    }
    const refData = (await refResp.json()) as { object?: { sha?: string } };
    const baseSha = refData.object?.sha;
    if (!baseSha) {
      return res.status(502).json({ error: "Nu am putut obține SHA-ul ramurii de bază." });
    }

    // 2b. Citește fișierul din ramura implicită ÎNAINTE de a crea ramura și compară-l cu preview.before
    const encodedPath = resolved.rel.split("/").map(encodeURIComponent).join("/");
    const baseContentResp = await safeConnectorFetch(
      `https://api.github.com/repos/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(baseBranch)}`,
      { headers: ghHeaders }
    );
    let existingFile: { sha?: string; content?: string; encoding?: string } = {};
    if (baseContentResp.status === 404) {
      // Fișier nou: nu există încă pe ramura implicită, continuăm.
      existingFile = {};
    } else if (!baseContentResp.ok) {
      return res.status(502).json({
        error: `Nu am putut citi fișierul „${resolved.rel}” din ramura implicită ${baseBranch} (HTTP ${baseContentResp.status}).`,
      });
    } else {
      existingFile = (await baseContentResp.json()) as { sha?: string; content?: string; encoding?: string };
      const remoteContent =
        existingFile.encoding === "base64" && typeof existingFile.content === "string"
          ? Buffer.from(existingFile.content.replace(/\s+/g, ""), "base64").toString("utf8")
          : typeof existingFile.content === "string"
            ? existingFile.content
            : "";
      if (isPreviewStale(remoteContent, preview.before)) {
        pendingPreviews.delete(preview.id);
        return res.status(409).json({
          code: "JULES_PREVIEW_STALE",
          error: "Fișierul s-a schimbat între timp, cere o previzualizare nouă.",
        });
      }
    }

    // 3. Creează o ramură nouă (NICIODATĂ direct în main)
    const branchName = `jules/${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const createBranchResp = await safeConnectorFetch(`https://api.github.com/repos/${repo}/git/refs`, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: baseSha }),
    });
    if (!createBranchResp.ok) {
      return res.status(502).json({ error: `Nu am putut crea ramura nouă (HTTP ${createBranchResp.status}).` });
    }

    // 4. Scrie modificarea DOAR pe ramura nouă (folosind SHA-ul fișierului din ramura de bază, dacă există)
    const putResp = await safeConnectorFetch(`https://api.github.com/repos/${repo}/contents/${encodedPath}`, {
      method: "PUT",
      headers: ghHeaders,
      body: JSON.stringify({
        message: `[Jules] ${title}`,
        content: Buffer.from(preview.after, "utf8").toString("base64"),
        branch: branchName,
        ...(existingFile.sha ? { sha: existingFile.sha } : {}),
      }),
    });
    if (!putResp.ok) {
      return res.status(502).json({ error: `Nu am putut încărca fișierul pe ramura nouă (HTTP ${putResp.status}).` });
    }

    // 6. Deschide Pull Request către ramura implicită
    const prResp = await safeConnectorFetch(`https://api.github.com/repos/${repo}/pulls`, {
      method: "POST",
      headers: ghHeaders,
      body: JSON.stringify({
        title: `[Jules] ${title}`,
        head: branchName,
        base: baseBranch,
        body: `Modificare propusă și confirmată de utilizator în AP Agent.\n\nFișier: \`${resolved.rel}\`\nRamură: \`${branchName}\` → \`${baseBranch}\` (niciodată commit direct în \`main\`).`,
      }),
    });
    if (!prResp.ok) {
      return res.status(502).json({ error: `Nu am putut deschide Pull Request-ul (HTTP ${prResp.status}).` });
    }
    const pr = (await prResp.json()) as { number?: number; html_url?: string };

    return res.json({
      ok: true,
      pullRequest: {
        repo,
        branch: branchName,
        baseBranch,
        number: pr.number,
        url: pr.html_url,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la crearea Pull Request-ului pe GitHub." });
  }
});

// Ruta veche /execute este blocată explicit ca să nu mai existe scriere fără previzualizare + confirmare!
julesRouter.post("/execute", (req, res) => {
  if (!requireJulesAccessKey(req, res)) return;
  return res.status(409).json({
    error:
      "Execuția directă fără previzualizare este dezactivată. Folosește /preview, apoi confirmă manual cu «Aplică» (/apply) sau «Trimite ca Pull Request» (/github-pr).",
  });
});

julesRouter.post("/github-dispatch", async (req, res) => {
  if (!requireJulesAccessKey(req, res)) return;
  try {
    const { title, prompt, repo = "" } = req.body || {};
    const cleanPrompt = String(prompt || "").trim().slice(0, 2500);
    if (!cleanPrompt) {
      return res.status(400).json({ error: "Lipsește descrierea sarcinii." });
    }

    const cleanRepo = String(repo || "").trim();
    const issueTitle = `[Jules] ${String(title || cleanPrompt.slice(0, 50)).trim()}`;
    const issueBody = `## Jules Task\n\n### Cerință\n${cleanPrompt}\n\n---\n*Trimis din AP Agent (cu confirmare manuală, niciodată direct în main).*`;

    const token = (process.env.GITHUB_TOKEN || "").trim();
    if (token && /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(cleanRepo)) {
      const ghResp = await safeConnectorFetch(`https://api.github.com/repos/${cleanRepo}/issues`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: issueTitle, body: issueBody }),
      });

      if (!ghResp.ok) {
        const errText = await ghResp.text().catch(() => "");
        return res.status(502).json({
          error: `GitHub API a răspuns cu HTTP ${ghResp.status}: ${errText.slice(0, 240)}`,
        });
      }
      const created = (await ghResp.json()) as { number?: number; html_url?: string };
      return res.json({
        ok: true,
        githubDispatch: {
          repo: cleanRepo,
          issueTitle,
          issueBody,
          issueNumber: created.number,
          issueUrl: created.html_url,
          status: "posted_to_github",
          tip: "Issue-ul a fost creat real pe GitHub.",
        },
      });
    }

    return res.json({
      ok: true,
      githubDispatch: {
        repo: cleanRepo || "neconfigurat",
        issueTitle,
        issueBody,
        status: "draft_missing_credentials",
        tip: "Configurează GITHUB_TOKEN în Secrets și introdu repo-ul în format owner/repo pentru publicare directă pe GitHub.",
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la dispatch GitHub." });
  }
});
