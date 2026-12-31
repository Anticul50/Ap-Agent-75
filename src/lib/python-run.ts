/**
 * Rulează cod Python pe dispozitiv (Pyodide), închis într-un cadru izolat: fără acces la datele aplicației, la chei,
 * la cont sau la fișiere. Rețeaua e permisă doar către jsDelivr, de unde vin motorul și bibliotecile.
 */
import { useSyncExternalStore } from "react";

const VERSION = "314.0.8";
const CDN = "https://cdn.jsdelivr.net";
const MAX_OUT = 20_000;
const LOAD_MS = 90_000;
const RUN_MS = 30_000;

export interface PyResult {
  ok: boolean;
  out: string;
  /** Imagini PNG făcute cu matplotlib, în base64. */
  plots: string[];
  ms: number;
}

const WORKER = `
const ready = import("${CDN}/npm/pyodide@${VERSION}/pyodide.mjs").then((m) => m.loadPyodide({ indexURL: "${CDN}/npm/pyodide@${VERSION}/", packageBaseUrl: "${CDN}/pyodide/v${VERSION}/full/" }));
ready.then(() => postMessage({ up: true }), (e) => postMessage({ up: false, out: String(e && e.message || e) }));
onmessage = async ({ data: { id, code } }) => {
  const py = await ready;
  let out = "";
  const add = (s) => { if (out.length < ${MAX_OUT}) out += s + "\\n"; };
  py.setStdout({ batched: add });
  py.setStderr({ batched: add });
  const ns = py.globals.get("dict")();
  ns.set("__name__", "__main__");
  let ok = true;
  let plots = [];
  try {
    await py.loadPackagesFromImports(code, { messageCallback() {}, errorCallback() {} });
    postMessage({ id, started: true });
    if (/matplotlib/.test(code)) py.runPython("import matplotlib; matplotlib.use('agg')");
    const last = await py.runPythonAsync(code, { globals: ns });
    if (last !== undefined && last !== null) add(typeof last === "object" && last.toString ? last.toString() : String(last === true ? "True" : last === false ? "False" : last));
    if (/matplotlib/.test(code)) {
      const p = py.runPython("import io, base64, matplotlib.pyplot as _p\\n_r = []\\nfor _n in _p.get_fignums()[:4]:\\n  _b = io.BytesIO(); _p.figure(_n).savefig(_b, format='png', dpi=110, bbox_inches='tight'); _r.append(base64.b64encode(_b.getvalue()).decode())\\n_p.close('all')\\n_r");
      plots = p.toJs();
    }
  } catch (e) {
    ok = false;
    const lines = String(e && e.message || e).trim().split("\\n");
    const at = lines.findIndex((l) => l.includes('File "<exec>"'));
    add((at >= 0 ? lines.slice(at) : lines.slice(-3)).join("\\n"));
  }
  postMessage({ id, ok, out: out.slice(0, ${MAX_OUT}), plots });
};`;

const FRAME = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: ${CDN}; worker-src blob:; connect-src ${CDN}"><script>
const w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER).replace(/</g, "\\u003c")}], { type: "text/javascript" })));
w.onmessage = (e) => parent.postMessage({ appy: e.data }, "*");
w.onerror = (e) => parent.postMessage({ appy: { up: false, out: e.message || "motorul nu a pornit" } }, "*");
onmessage = (e) => { if (e.source === parent) w.postMessage(e.data); };
</script>`;

let frame: HTMLIFrameElement | null = null;
let up: Promise<void> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let busy = false;
const listeners = new Set<() => void>();
const setBusy = (b: boolean) => {
  busy = b;
  listeners.forEach((f) => f());
};
export const usePythonBusy = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => busy);

/** Închide motorul: și codul care nu se mai termină. */
export function stopPython(): void {
  frame?.remove();
  frame = null;
  up = null;
}
function on(handler: (d: any) => void): () => void {
  const from = frame?.contentWindow;
  const fn = (e: MessageEvent) => {
    if (from && e.source === from && e.data?.appy) handler(e.data.appy);
  };
  window.addEventListener("message", fn);
  return () => window.removeEventListener("message", fn);
}
function start(): Promise<void> {
  up ??= new Promise<void>((ok, no) => {
    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts"); // fără allow-same-origin: nu vede nimic din aplicație
    frame.setAttribute("aria-hidden", "true");
    frame.title = "Python";
    frame.style.display = "none";
    frame.srcdoc = FRAME;
    document.body.append(frame);
    const end = (err?: string) => {
      off();
      clearTimeout(t);
      if (!err) return ok();
      stopPython();
      no(new Error(err));
    };
    const off = on((d) => "up" in d && end(d.up ? undefined : "Motorul Python nu s-a încărcat. Verifică internetul și încearcă din nou."));
    const t = setTimeout(() => end("Motorul Python se încarcă prea greu. Încearcă pe un internet mai bun."), LOAD_MS);
  });
  return up;
}

let queue: Promise<unknown> = Promise.resolve();
export function runPython(code: string): Promise<PyResult> {
  const job = queue.then(async () => {
    clearTimeout(idle);
    setBusy(true);
    try {
      await start();
      const id = Math.random().toString(36).slice(2);
      let began = Date.now();
      return await new Promise<PyResult>((ok) => {
        const end = (r: Omit<PyResult, "ms">) => {
          off();
          clearTimeout(t);
          ok({ ...r, ms: Date.now() - began });
        };
        const late = (why: string) => () => {
          stopPython();
          end({ ok: false, out: why, plots: [] });
        };
        let t = setTimeout(late("Bibliotecile cerute se descarcă prea greu."), LOAD_MS);
        const off = on((d) => {
          if (d.id !== id) return;
          if (d.started) {
            began = Date.now();
            clearTimeout(t);
            t = setTimeout(late(`Am oprit codul: rula de peste ${RUN_MS / 1000} de secunde.`), RUN_MS);
          } else end({ ok: Boolean(d.ok), out: String(d.out || "").trimEnd(), plots: Array.isArray(d.plots) ? d.plots.filter((p: unknown) => typeof p === "string") : [] });
        });
        frame!.contentWindow!.postMessage({ id, code: code.slice(0, 100_000) }, "*");
      });
    } catch (e: any) {
      return { ok: false, out: e?.message || "Codul nu a putut rula.", plots: [], ms: 0 };
    } finally {
      setBusy(false);
      idle = setTimeout(stopPython, 5 * 60_000); // eliberează memoria telefonului
    }
  });
  queue = job;
  return job;
}

/** Codul Python dintr-un răspuns al Aurei, dacă există. */
export const pythonIn = (text: string): string[] => [...text.matchAll(/```(?:python|py)\s*\n([\s\S]*?)```/gi)].map((m) => m[1]!.trim()).filter(Boolean);
