/** Documentul Yjs al spațiului de lucru, scris de trei module (workspace, e-Factura, automatizări) și păstrat în Firebase. */
import * as Y from "yjs";
import { durableFile } from "../../lib/durable-data.server";

/** Yjs unește singur două variante, fără pierderi. */
export function mergePkw(remote: string, local: string): string {
  const [r, l] = [JSON.parse(remote), JSON.parse(local)];
  const bytes = Y.mergeUpdates([Buffer.from(r.stateBase64 || "AAA=", "base64"), Buffer.from(l.stateBase64 || "AAA=", "base64")]);
  return JSON.stringify({ ...l, revision: Math.max(Number(r.revision) || 0, Number(l.revision) || 0) + 1, stateBase64: Buffer.from(bytes).toString("base64") });
}

export const pkwFile = durableFile("ap-knowledge-workspace.yjs.json", { merge: mergePkw });
