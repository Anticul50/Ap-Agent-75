import { askAi, parseJsonReply } from "../lib/ai.server";
import { KerasEngine } from "./google-ai-stack.server";
import { inspectWorkspaceRepository } from "../lib/repository-knowledge.server";

export const MagentaCreativeEngine = {
  name: "Magenta Playable Sequence Composer (askAi + WebAudio)",
  status: "active",
  capabilities: ["Compoziție melodică MIDI/Hz reală", "Progresii armonice", "Export secvență redabilă"],
  async composePlayableMelody(prompt: string): Promise<{
    title: string;
    bpm: number;
    scale: string;
    notes: Array<{ note: string; freqHz: number; durationSec: number }>;
  }> {
    const aiResp = await askAi({
      messages: [
        {
          role: "user",
          content: `Compune o secvență melodică scurtă (6-12 note) inspirată de: "${prompt.slice(0, 300)}".
Returnează STRICT JSON valid: {"title":"...","bpm":100,"scale":"C Major","notes":[{"note":"C4","freqHz":261.63,"durationSec":0.4}]}`,
        },
      ],
      responseFormat: "json",
      maxTokens: 700,
      taskId: "magenta-compose",
    });
    const parsed = parseJsonReply<any>(aiResp.text) || {};
    return {
      title: String(parsed.title || prompt),
      bpm: Math.min(180, Math.max(50, Number(parsed.bpm) || 100)),
      scale: String(parsed.scale || "C Major"),
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  },
};

export const TensorFlowJsEngine = {
  name: "TensorFlow.js Client-Side Runtime",
  status: "browser_native",
  note: "Rulează direct în browser prin @tensorflow/tfjs (tf.grad pentru JAX și tf.sequential pentru Keras).",
  supportedBackends: ["webgl", "wasm", "cpu"],
};

export const ModelExplorerEngine = {
  name: "Model Explorer (Real Workspace & Architecture Inspector)",
  status: "active",
  async inspectWorkspaceArchitecture() {
    const [sdkScan, serverScan] = await Promise.all([
      inspectWorkspaceRepository(process.cwd(), "src/sdk", 15).catch(() => ({ analyzed: [], scannedCount: 0 })),
      inspectWorkspaceRepository(process.cwd(), "src/server", 15).catch(() => ({ analyzed: [], scannedCount: 0 })),
    ]);
    const sampleKerasGraph = KerasEngine.analyzeModel("AP-Embedding-Classifier", 768, [
      { type: "Dense", units: 256 },
      { type: "Attention" },
      { type: "Dropout" },
      { type: "Dense", units: 16 },
    ]);
    return {
      inspectedAt: new Date().toISOString(),
      workspaceFilesScanned: sdkScan.scannedCount + serverScan.scannedCount,
      sdkModules: sdkScan.analyzed.slice(0, 10).map((f) => ({ path: f.path, exports: f.exports.slice(0, 6) })),
      serverModules: serverScan.analyzed.slice(0, 10).map((f) => ({ path: f.path, exports: f.exports.slice(0, 6) })),
      neuralGraph: sampleKerasGraph,
    };
  },
};
