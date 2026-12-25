import { Router } from "express";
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
  };
}

let julesTasks: JulesTaskPlan[] = [];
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
 * Strict sandbox validation: Jules may only inspect or modify `.ts`/`.tsx`/`.css` files inside `src/`
 * (excluding sensitive security/credential files).
 */
function safeResolveSrcFile(relPath: string): { ok: true; rel: string; abs: string } | { ok: false; error: string } {
  const cleaned = String(relPath || "").replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!cleaned || cleaned.includes("..") || cleaned.includes("\0")) {
    return { ok: false, error: "Cale de fișier invalidă (path traversal blocat)." };
  }
  const srcRoot = path.resolve(process.cwd(), "src");
  const abs = path.resolve(process.cwd(), cleaned);
  if (!abs.startsWith(srcRoot + path.sep)) {
    return { ok: false, error: "Acces interzis: Jules poate modifica exclusiv fișiere din directorul src/." };
  }
  if (!/\.(ts|tsx|css)$/i.test(abs)) {
    return { ok: false, error: "Sunt permise doar fișiere sursă TypeScript/React/CSS (.ts, .tsx, .css)." };
  }
  if (/(access-guard|firebase|secret|\.env|durable-data)/i.test(cleaned)) {
    return { ok: false, error: "Fișier protejat de securitate: nu poate fi suprascris autonom." };
  }
  return { ok: true, rel: path.relative(process.cwd(), abs).replace(/\\/g, "/"), abs };
}

julesRouter.get("/status", async (_req, res) => {
  const hasGeminiKey = Boolean((process.env.GEMINI_API_KEY || "").trim());
  const githubConnected = Boolean((process.env.GITHUB_TOKEN || "").trim());

  return res.json({
    ok: true,
    jules: {
      name: "Google Jules (Autonomous Software Engineer)",
      summary: "Jules rulează cu sandbox strict pe src/, persistență Firestore și validare automată tsc --noEmit.",
      recentTasksCount: julesTasks.length,
      modes: {
        github_integration: {
          available: true,
          status: githubConnected ? "connected" : "ready_for_credentials",
          description: "Jules ca GitHub App / Cloud Runner — creează real GitHub Issues când GITHUB_TOKEN este configurat.",
          features: ["Creare reală GitHub Issues", "Comenzi /jules", "Persistență istoric"],
        },
        reconstructed_engine: {
          available: hasGeminiKey,
          status: hasGeminiKey ? "operational" : "missing_gemini_key",
          description: "Motorul autonom Jules inspectează AST-ul proiectului, aplică patch-uri exclusiv în src/ și validează cu tsc.",
          features: [
            "Inspecție AST automată",
            "Sandbox strict src/ + protecție fișiere critice",
            "Rulare automată tsc --noEmit cu rollback la eroare",
            "Audit complet salvat în Firestore",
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

    const planPrompt = `Ești Jules, agentul autonom de inginerie software Google.
Utilizatorul solicită următoarea sarcină de cod:
"${prompt}"

Context fișiere reale din depozit (${repoContext.rootDir}, ${repoContext.scannedCount} fișiere scanate):
${fileListSummary || "Proiect TypeScript/React pe Vite."}

Generează un plan tehnic real în limba română, alegând doar fișiere existente din lista de mai sus.`;

    const aiResp = await runGeminiInteraction({
      model: "gemini-helium",
      input: planPrompt,
      taskId: "jules-plan",
      estimatedEur: 0.003,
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

    const plan: JulesTaskPlan = {
      id: `jules-${Date.now()}`,
      title: String(parsed.title || prompt.slice(0, 80)),
      mode,
      filesToInspect: safeFiles.length > 0 ? safeFiles : repoContext.analyzed.slice(0, 2).map((f) => f.path),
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

julesRouter.post("/execute", async (req, res) => {
  try {
    const { prompt, filesToInspect, planId } = req.body || {};
    const cleanPrompt = String(prompt || "").trim().slice(0, 2500);
    if (!cleanPrompt) {
      return res.status(400).json({ error: "Lipsește promptul pentru execuție." });
    }

    const requestedFile =
      Array.isArray(filesToInspect) && filesToInspect.length > 0 ? String(filesToInspect[0]) : "";
    const resolved = safeResolveSrcFile(requestedFile);
    if (!resolved.ok) {
      return res.status(400).json({ error: resolved.error });
    }

    let originalContent = "";
    try {
      originalContent = await fsp.readFile(resolved.abs, "utf8");
    } catch {
      return res.status(404).json({ error: `Nu s-a putut citi fișierul țintă: ${resolved.rel}` });
    }

    if (originalContent.length > 45_000) {
      return res.status(400).json({ error: "Fișierul depășește limita sigură de editare integrală (45 KB)." });
    }

    const fixPrompt = `Ești Jules, inginerul software autonom Google.
Sarcina solicitată: "${cleanPrompt}"
Fișier: ${resolved.rel}

Conținut complet actual:
${originalContent}

Returnează DOAR codul TypeScript/React complet actualizat, fără blocuri markdown și fără explicații.`;

    const aiResp = await runGeminiInteraction({
      model: "gemini-4-neon",
      input: fixPrompt,
      taskId: "jules-execute",
      estimatedEur: 0.01,
    });

    const newContent = aiResp.text
      .replace(/^```(?:typescript|tsx|ts|css)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();

    if (!newContent || newContent.length < 20) {
      return res.status(502).json({ error: "Modelul a returnat un conținut invalid pentru fișier." });
    }

    await fsp.writeFile(resolved.abs, newContent, "utf8");

    let buildOutput = "";
    let success = true;
    try {
      const { stdout, stderr } = await execAsync("npx tsc --noEmit", { cwd: process.cwd(), timeout: 60_000 });
      buildOutput = (stdout + "\n" + stderr).trim() || "tsc --noEmit a trecut fără erori.";
    } catch (tscErr: any) {
      success = false;
      buildOutput = ((tscErr?.stdout || "") + "\n" + (tscErr?.stderr || tscErr?.message || "")).trim();
      await fsp.writeFile(resolved.abs, originalContent, "utf8");
    }

    const executionResult = {
      success,
      modifiedFile: resolved.rel,
      diffApplied: success
        ? `Modificat ${resolved.rel} și validat cu tsc --noEmit.`
        : `Patch respins de tsc; ${resolved.rel} a fost restaurat automat.`,
      buildOutput: buildOutput.slice(0, 2000),
      error: success ? undefined : "Eroare de compilare TypeScript după patch. Fișierul a fost restaurat.",
      executedAt: new Date().toISOString(),
    };

    if (planId) {
      julesTasks = julesTasks.map((t) => (t.id === planId ? { ...t, executionResult } : t));
      persistTasks();
    }

    return res.json({ ok: true, executionResult });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la execuția autonomă Jules." });
  }
});

julesRouter.post("/github-dispatch", async (req, res) => {
  try {
    const { title, prompt, repo = "" } = req.body || {};
    const cleanPrompt = String(prompt || "").trim().slice(0, 2500);
    if (!cleanPrompt) {
      return res.status(400).json({ error: "Lipsește descrierea sarcinii." });
    }

    const cleanRepo = String(repo || "").trim();
    const issueTitle = `[Jules] ${String(title || cleanPrompt.slice(0, 50)).trim()}`;
    const issueBody = `## Jules Autonomous Task\n\n### Cerință\n${cleanPrompt}\n\n### Comenzi Jules\n- \`/jules run\`\n- \`--verify: tsc --noEmit\`\n\n---\n*Trimis din Directorul Operațional AP Agent.*`;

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
          julesCommand: `/jules solve: "${cleanPrompt.slice(0, 100)}"`,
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
        julesCommand: `/jules solve: "${cleanPrompt.slice(0, 100)}"`,
        status: "draft_missing_credentials",
        tip: "Configurează GITHUB_TOKEN în Secrets și introdu repo-ul în format owner/repo pentru publicare directă pe GitHub.",
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Eroare la dispatch GitHub." });
  }
});
