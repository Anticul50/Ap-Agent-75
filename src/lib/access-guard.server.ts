/**
 * Protecția serverului cu AP_ACCESS_KEY. Fără variabilă merg conversația și uneltele care nu țin date;
 * ce păstrează datele tale sau trimite în numele tău rămâne închis.
 * Cu variabilă: /api/* cere antetul x-ap-key (sau ?k= la WebSocket), comparat în timp constant.
 */
import crypto from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { NextFunction, Request, Response } from "express";

// /api/whatsapp/webhook: Meta nu are cheia AP; se verifică prin token (GET) și semnătura HMAC (POST).
// /api/mcp: Claude Desktop / claude.ai folosește Authorization: Bearer <AP_MCP_TOKEN> verificat în unified-mcp-router (fail-closed).
// /api/background/tick: trezire programată protejată prin antetul x-ap-cron (AP_CRON_SECRET, timp constant + limitare încercări).
const OPEN_PATHS = new Set([
  "/api/health",
  "/api/access/status",
  "/api/whatsapp/webhook",
  "/api/mcp",
  "/api/telegram/webhook", // verificat cu secretul făcut din codul botului
  "/api/background/tick",
]);

export function accessKeyConfigured(): boolean {
  return Boolean((process.env.AP_ACCESS_KEY || "").trim());
}

export function keyMatches(given: unknown): boolean {
  const expected = (process.env.AP_ACCESS_KEY || "").trim();
  if (!expected) return true;
  if (typeof given !== "string" || !given) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

// Parole greșite DIFERITE de la aceeași adresă: după 10, pauză 5 minute. Cereri repetate cu aceeași parolă veche
// (aplicația trimite mai multe odată) sau fără parolă nu se numără, ca proprietarul să nu se blocheze singur.
const MAX_WRONG = 10;
const PAUSE_MS = 5 * 60_000;
const wrong = new Map<string, { keys: Set<string>; until: number }>();

/** Verifică cheia și ține minte încercările greșite. */
export function tryKey(req: Pick<IncomingMessage, "headers" | "socket">, given: unknown): "ok" | "wrong" | "paused" {
  if (!accessKeyConfigured()) return "ok";
  // Google adaugă adresa reală la sfârșitul listei; ce e înaintea ei poate fi inventat de client.
  const ip = String(req.headers["x-forwarded-for"] || "").split(",").pop()!.trim() || req.socket.remoteAddress || "?";
  let tries = wrong.get(ip);
  if (tries && tries.until < Date.now()) {
    wrong.delete(ip);
    tries = undefined;
  }
  if (tries && tries.keys.size >= MAX_WRONG) return "paused";
  if (keyMatches(given)) return "ok";
  if (typeof given === "string" && given) {
    if (!tries) {
      if (wrong.size >= 5000) wrong.clear();
      wrong.set(ip, (tries = { keys: new Set(), until: 0 }));
    }
    tries.keys.add(crypto.createHash("sha256").update(given).digest("base64"));
    tries.until = Date.now() + PAUSE_MS;
  }
  return "wrong";
}

/** Fișierele serverului (mesaje, facturi, cheltuieli, chei) nu se descarcă. În AI Studio, Vite le-ar servi ca pe orice fișier. */
export function blockPrivateFiles(req: Request, res: Response, next: NextFunction) {
  let path = req.path;
  try {
    path = decodeURIComponent(path);
  } catch {
    /* adresă stricată: o verificăm așa cum e */
  }
  if (/[\\/]\.(ap-agent-data|env|git)/i.test(path)) return res.sendStatus(404);
  next();
}

// Doar cele două căi publice ale Certificatului APS viu (imaginea SVG și pagina publică de verificare), numai GET/HEAD.
const PUBLIC_APS_BADGE_PATHS = [
  /^\/api\/aps-badge\/[a-z0-9_-]{4,64}\.svg$/,
  /^\/api\/aps-badge\/[a-z0-9_-]{4,64}\/certificat$/,
];

export function isPublicApsBadgePath(method: string | undefined, normalizedPath: string): boolean {
  const m = String(method || "GET").toUpperCase();
  if (m !== "GET" && m !== "HEAD") return false;
  return PUBLIC_APS_BADGE_PATHS.some((re) => re.test(normalizedPath));
}

// Unelte care nu păstrează nimic despre tine și nu trimit nimic: singurele integrări deschise fără cheie.
const STATELESS = /^\/api\/integrations\/(?:public|creative|lookout|alpha|ai-stack|google-official|claude-mcp|jules)(?:\/|$)/;
const PRIVATE = /^\/api\/(?:whatsapp|integrations|tenders|tender-dossier|work|meetings|mcp-client|agency)(?:\/|$)/;
/** Fără cheie, oricine știe adresa ar putea citi mesaje și facturi sau trimite în numele tău. */
export const privateWithoutKey = (path: string): boolean => PRIVATE.test(path) && !STATELESS.test(path);

export function accessGuard(req: Request, res: Response, next: NextFunction) {
  // Express nu ține cont de litere mari: /API/chat ajunge la aceeași rută ca /api/chat, deci comparăm cu litere mici.
  const path = req.path.toLowerCase();
  const normalizedPath = path.length > 1 ? path.replace(/\/+$/, "") : path;
  if (
    !normalizedPath.startsWith("/api/") ||
    OPEN_PATHS.has(normalizedPath) ||
    isPublicApsBadgePath(req.method, normalizedPath)
  ) {
    return next();
  }
  if (!accessKeyConfigured()) {
    if (!privateWithoutKey(normalizedPath)) return next();
    return res.status(503).json({ ok: false, error: "Închis până pui o parolă: în AI Studio, la Secrets, adaugă AP_ACCESS_KEY. Fără ea, oricine știe adresa ți-ar putea citi datele.", accessKeyMissing: true });
  }
  const result = tryKey(req, req.get("x-ap-key"));
  if (result === "ok") return next();
  if (result === "paused") return res.status(429).json({ error: "Prea multe parole greșite. Așteaptă 5 minute și încearcă din nou.", accessKeyRequired: true });
  res.status(401).json({ error: "Cheie de acces lipsă sau greșită. Scrie-o în Setări → Confidențialitate.", accessKeyRequired: true });
}
