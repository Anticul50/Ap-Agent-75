/**
 * Limitele pentru vocea live, puse în jurul sesiunii Gemini Live (codul ei rămâne neatins):
 * parola, 10 minute pe zi și plafonul de bani. Se verifică la deschidere și din 5 în 5 secunde cât timp vorbești.
 */
import type { IncomingMessage } from "node:http";
import { WebSocket, type WebSocketServer } from "ws";
import type { CostBudgetGuard } from "../sdk/security-cost-guard";
import { tryKey } from "./access-guard.server";

export function guardLiveVoice(wss: WebSocketServer, budget: CostBudgetGuard, everyMs = 5000): void {
  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    const stop = (error: string, budgetBlocked = false) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ error, budgetBlocked }));
      ws.close();
    };
    const access = tryKey(req, new URLSearchParams(req.url?.split("?")[1] || "").get("k"));
    if (access === "paused") return stop("Prea multe parole greșite. Așteaptă 5 minute și încearcă din nou.");
    if (access === "wrong") return stop("Cheie de acces lipsă sau greșită (Setări → Confidențialitate).");

    const check = () => {
      const voice = budget.canSpendLiveVoice(1);
      const money = voice.allowed ? budget.canSpend(0.001) : voice;
      if (!money.allowed) stop(money.reason || "Limita pentru voce a fost atinsă.", true);
    };
    check();
    const timer = setInterval(check, everyMs);
    ws.on("close", () => clearInterval(timer));
  });
}
