/**
 * Protecția serverului cu AP_ACCESS_KEY. Fără variabilă: deschis (compatibil cu ce era).
 * Cu variabilă: /api/* cere antetul x-ap-key (sau ?k= la WebSocket), comparat în timp constant.
 */
import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

// /api/whatsapp/webhook: Meta nu are cheia AP; se verifică prin token (GET) și semnătura HMAC (POST).
const OPEN_PATHS = new Set(["/api/health", "/api/access/status", "/api/whatsapp/webhook"]);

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

export function accessGuard(req: Request, res: Response, next: NextFunction) {
  // Express nu ține cont de litere mari: /API/chat ajunge la aceeași rută ca /api/chat, deci comparăm cu litere mici.
  const path = req.path.toLowerCase();
  if (!path.startsWith("/api/") || OPEN_PATHS.has(path) || !accessKeyConfigured()) return next();
  if (keyMatches(req.get("x-ap-key"))) return next();
  res.status(401).json({ error: "Cheie de acces lipsă sau greșită. Scrie-o în Setări → Confidențialitate.", accessKeyRequired: true });
}
