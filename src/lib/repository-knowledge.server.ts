/**
 * Repository Knowledge Intelligence (05.05) — server-side AST & dependency inspector
 * using the local TypeScript compiler API with safe directory confinement.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { sanitizeForAi } from "./privacy-filter";
import { guardUntrustedContent } from "../sdk/security-cost-guard";

export interface AnalyzedRepoFile {
  path: string;
  language: "typescript" | "javascript" | "other";
  exports: string[];
  symbols: string[];
  imports: string[];
  lineCount: number;
  summary: string;
}

const ALLOWED_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const BLOCKED_DIRS = new Set(["node_modules", ".git", "dist", ".ap-agent-data", ".aistudio"]);
const BLOCKED_FILE_RE = /(^\.env|firebase-applet-config|secret|credential|\.key$|\.pem$)/i;

function extractWithRegexFallback(content: string): {
  exports: string[];
  symbols: string[];
  imports: string[];
} {
  const exportsList = new Set<string>();
  const symbols = new Set<string>();
  const imports = new Set<string>();

  for (const m of content.matchAll(/import\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g)) {
    if (m[1]) imports.add(m[1]);
  }
  for (const m of content.matchAll(
    /export\s+(?:async\s+)?(?:function|class|interface|type|enum|const|let)\s+([A-Za-z_$][\w$]*)/g
  )) {
    if (m[1]) {
      exportsList.add(m[1]);
      symbols.add(m[1]);
    }
  }
  for (const m of content.matchAll(/(?:^|\n)\s*(?:async\s+)?(?:function|class|interface|type)\s+([A-Za-z_$][\w$]*)/g)) {
    if (m[1]) symbols.add(m[1]);
  }
  return {
    exports: Array.from(exportsList).slice(0, 30),
    symbols: Array.from(symbols).slice(0, 40),
    imports: Array.from(imports).slice(0, 30),
  };
}

export async function analyzeSourceFileAst(
  filePath: string,
  rawContent: string
): Promise<AnalyzedRepoFile> {
  const guarded = guardUntrustedContent(rawContent, filePath, 120_000);
  const content = sanitizeForAi(guarded.safeText).sanitizedText;
  const ext = path.extname(filePath).toLowerCase();
  const language: AnalyzedRepoFile["language"] =
    ext === ".ts" || ext === ".tsx"
      ? "typescript"
      : ext === ".js" || ext === ".jsx" || ext === ".mjs" || ext === ".cjs"
        ? "javascript"
        : "other";
  const lineCount = content ? content.split(/\r?\n/).length : 0;

  let exportsList: string[] = [];
  let symbolsList: string[] = [];
  let importsList: string[] = [];

  try {
    const esbuildName = "esbuild";
    const acornName = "acorn";
    const esbuild = (await import(esbuildName)) as {
      transformSync: (code: string, opts: { loader: string; format: string }) => { code: string };
    };
    const acorn = (await import(acornName)) as {
      parse: (code: string, opts: { ecmaVersion: string; sourceType: string }) => any;
    };

    const expSet = new Set<string>();
    const symSet = new Set<string>();
    const impSet = new Set<string>();

    // Preserve TypeScript-only declarations and type/value imports before esbuild strips type annotations
    for (const m of content.matchAll(
      /(?:^|[\n;{}])\s*(export\s+)?(?:declare\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/g
    )) {
      if (m[2]) {
        symSet.add(m[2]);
        if (m[1]) expSet.add(m[2]);
      }
    }
    for (const m of content.matchAll(
      /(?:^|[\n;])\s*import\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g
    )) {
      if (m[1]) impSet.add(m[1]);
    }

    const loader =
      ext === ".tsx" ? "tsx" : ext === ".ts" ? "ts" : ext === ".jsx" ? "jsx" : "js";
    const transformed = esbuild.transformSync(content, { loader, format: "esm" });
    const ast = acorn.parse(transformed.code, {
      ecmaVersion: "latest",
      sourceType: "module",
    });

    const recordDecl = (decl: any, isExported: boolean) => {
      if (!decl || typeof decl !== "object") return;
      if (
        (decl.type === "FunctionDeclaration" || decl.type === "ClassDeclaration") &&
        decl.id?.name
      ) {
        symSet.add(decl.id.name);
        if (isExported) expSet.add(decl.id.name);
      } else if (decl.type === "VariableDeclaration" && Array.isArray(decl.declarations)) {
        for (const d of decl.declarations) {
          if (d?.id?.type === "Identifier" && d.id.name) {
            symSet.add(d.id.name);
            if (isExported) expSet.add(d.id.name);
          }
        }
      }
    };

    for (const node of ast?.body || []) {
      if (node.type === "ImportDeclaration" && typeof node.source?.value === "string") {
        impSet.add(node.source.value);
      } else if (node.type === "ExportAllDeclaration" && typeof node.source?.value === "string") {
        impSet.add(node.source.value);
      } else if (node.type === "ExportNamedDeclaration") {
        if (typeof node.source?.value === "string") {
          impSet.add(node.source.value);
        }
        if (node.declaration) {
          recordDecl(node.declaration, true);
        }
        if (Array.isArray(node.specifiers)) {
          for (const sp of node.specifiers) {
            if (sp?.exported?.name) expSet.add(sp.exported.name);
          }
        }
      } else if (node.type === "ExportDefaultDeclaration") {
        if (node.declaration?.id?.name) {
          symSet.add(node.declaration.id.name);
          expSet.add(node.declaration.id.name);
        } else {
          expSet.add("default");
        }
      } else {
        recordDecl(node, false);
      }
    }

    exportsList = Array.from(expSet).slice(0, 30);
    symbolsList = Array.from(symSet).slice(0, 40);
    importsList = Array.from(impSet).slice(0, 30);
  } catch {
    const fb = extractWithRegexFallback(content);
    exportsList = fb.exports;
    symbolsList = fb.symbols;
    importsList = fb.imports;
  }

  const summaryParts = [
    `${filePath} (${lineCount} linii)`,
    exportsList.length ? `Exportă: ${exportsList.slice(0, 8).join(", ")}` : "Fără exporturi directe",
    importsList.length ? `Dependențe: ${importsList.slice(0, 6).join(", ")}` : "Fără importuri",
  ];

  return {
    path: filePath,
    language,
    exports: exportsList,
    symbols: symbolsList,
    imports: importsList,
    lineCount,
    summary: summaryParts.join(" · "),
  };
}

export async function inspectWorkspaceRepository(
  baseRoot = process.cwd(),
  requestedSubdir = "src",
  maxFiles = 20
): Promise<{ rootDir: string; analyzed: AnalyzedRepoFile[]; scannedCount: number }> {
  const safeBase = path.resolve(baseRoot);
  const relRequested = String(requestedSubdir || "src").replace(/^\/+/, "") || "src";
  const resolvedTarget = path.resolve(safeBase, relRequested);

  if (resolvedTarget !== safeBase && !resolvedTarget.startsWith(safeBase + path.sep)) {
    throw new Error("Calea solicitată iese din directorul proiectului.");
  }
  const baseSegment = path.relative(safeBase, resolvedTarget).split(path.sep)[0] || "";
  if (BLOCKED_DIRS.has(baseSegment) || BLOCKED_FILE_RE.test(baseSegment)) {
    throw new Error("Director neautorizat pentru inspecție cod.");
  }

  const collected: string[] = [];
  const walk = async (dir: string) => {
    if (collected.length >= maxFiles) return;
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (collected.length >= maxFiles) break;
      if (entry.name.startsWith(".") || BLOCKED_DIRS.has(entry.name) || BLOCKED_FILE_RE.test(entry.name)) {
        continue;
      }
      const fullPath = path.resolve(dir, entry.name);
      if (!fullPath.startsWith(safeBase + path.sep)) continue;
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && ALLOWED_EXTS.has(path.extname(entry.name).toLowerCase())) {
        collected.push(fullPath);
      }
    }
  };

  await walk(resolvedTarget);
  const analyzed: AnalyzedRepoFile[] = [];
  for (const fullPath of collected) {
    const stat = await fs.stat(fullPath).catch(() => null);
    if (!stat || stat.size > 120_000) continue;
    const content = await fs.readFile(fullPath, "utf8").catch(() => "");
    const relPath = path.relative(safeBase, fullPath).replace(/\\/g, "/");
    analyzed.push(await analyzeSourceFileAst(relPath, content));
  }

  return {
    rootDir: path.relative(safeBase, resolvedTarget).replace(/\\/g, "/") || ".",
    analyzed,
    scannedCount: collected.length,
  };
}
