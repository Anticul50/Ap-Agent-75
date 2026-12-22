/**
 * AP AGENT — UNIVERSAL VOICE ROUTER & MIHAI FALLBACK ENGINE
 *
 * Implements the universal voice switching router for AURA Web Native:
 * - Default: GEMINI_LIVE (P0 protected, bidirectional audio streaming)
 * - Fallbacks:
 *   - MIHAI_WEB_LOCAL: Browser-native ONNX Runtime Web synthesis (0 EUR, runs offline)
 *   - MIHAI_VPS_LOCAL: Server-side Linux/VPS synthesis (/api/tts)
 *   - MIHAI_HYBRID: Web Speech STT -> AURA Core / LLM -> Piper Mihai TTS
 *   - FULL_LOCAL: 100% offline pipeline
 * - Automatic seamless failover on Gemini Live quota exhaustion, network drop, or user toggle
 * - Conversational continuity: preserves turns, user instructions, facts, and agent identity
 * - AP Cost Guard enforcement: 0 EUR authorization strictly enforced
 */

import { piperMihaiWebEngine, type MihaiEngineStatus } from "./piper-mihai-tts";
import { normalizeRomanianTextForTts } from "./romanian-phonemizer";
import { APConversationalContinuityStore } from "./final-operational-release-029";

export type APVoiceEngineMode =
  | "GEMINI_LIVE"
  | "MIHAI_WEB_LOCAL"
  | "MIHAI_VPS_LOCAL"
  | "MIHAI_HYBRID"
  | "FULL_LOCAL";

export interface APVoiceRouterState {
  currentMode: APVoiceEngineMode;
  geminiLiveAvailable: boolean;
  mihaiWebCached: boolean;
  mihaiWebStatus: MihaiEngineStatus;
  fallbackActive: boolean;
  lastFallbackReason?: string;
  activeLanguage: string;
  assistantName: string;
}

export class APUniversalVoiceRouter {
  private mode: APVoiceEngineMode = "GEMINI_LIVE";
  private geminiLiveAvailable = true;
  private fallbackActive = false;
  private lastFallbackReason?: string;
  private activeLanguage = "ro-RO";
  private assistantName = "Aura";
  private continuityStore = new APConversationalContinuityStore();
  private listeners = new Set<(state: APVoiceRouterState) => void>();

  constructor() {
    piperMihaiWebEngine.onStatusChange((_status) => {
      this.notify();
    });
  }

  public getState(): APVoiceRouterState {
    return {
      currentMode: this.mode,
      geminiLiveAvailable: this.geminiLiveAvailable,
      mihaiWebCached: piperMihaiWebEngine.getStatus() === "ready",
      mihaiWebStatus: piperMihaiWebEngine.getStatus(),
      fallbackActive: this.fallbackActive,
      lastFallbackReason: this.lastFallbackReason,
      activeLanguage: this.activeLanguage,
      assistantName: this.assistantName,
    };
  }

  public subscribe(listener: (state: APVoiceRouterState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  private notify() {
    const s = this.getState();
    for (const l of this.listeners) {
      try {
        l(s);
      } catch {}
    }
  }

  /**
   * Sets the voice mode manually
   */
  public setVoiceMode(targetMode: APVoiceEngineMode): boolean {
    this.mode = targetMode;
    this.fallbackActive = targetMode !== "GEMINI_LIVE";
    this.notify();
    return true;
  }

  /**
   * Triggered when Gemini Live drops or exhausts quota (RESOURCE_EXHAUSTED).
   * Seamlessly switches to Piper Mihai Local without losing conversational context.
   */
  public triggerSeamlessFallback(reason: string): APVoiceEngineMode {
    console.warn(`[VoiceRouter] Gemini Live unavailable (${reason}). Switching to Piper Mihai Local fallback.`);
    this.geminiLiveAvailable = false;
    this.fallbackActive = true;
    this.lastFallbackReason = reason;

    // Default fallback priority: Web Native Local first -> VPS Local second
    this.mode = "MIHAI_WEB_LOCAL";
    this.notify();
    return this.mode;
  }

  /**
   * Re-arms Gemini Live when connectivity is verified
   */
  public restoreGeminiLive(): boolean {
    this.geminiLiveAvailable = true;
    this.fallbackActive = false;
    this.mode = "GEMINI_LIVE";
    this.lastFallbackReason = undefined;
    this.notify();
    return true;
  }

  /**
   * Preserves a conversational turn in the continuity store
   */
  public recordTurn(role: "user" | "assistant", text: string) {
    if (!text || !text.trim()) return;
    this.continuityStore.recordTurn(role, text.trim(), Date.now());
  }

  /**
   * Synthesizes and speaks text using the active fallback engine (Piper Mihai)
   */
  public async speakFallback(
    text: string,
    options?: {
      onStart?: () => void;
      onEnd?: () => void;
      speechRate?: number;
      preferServerVps?: boolean;
    }
  ): Promise<boolean> {
    const clean = normalizeRomanianTextForTts(text);
    if (!clean) return false;

    this.recordTurn("assistant", clean);

    // 1. Try Browser Web Native ONNX (0 EUR, completely local)
    if (!options?.preferServerVps && this.mode !== "MIHAI_VPS_LOCAL") {
      try {
        const spoken = await piperMihaiWebEngine.speak(clean, {
          speechRate: options?.speechRate || 1.0,
          onStart: options?.onStart,
          onEnd: options?.onEnd,
        });
        if (spoken) return true;
      } catch (err) {
        console.warn("[VoiceRouter] Web Native synthesis fallback failed, trying VPS endpoint:", err);
      }
    }

    // 2. Try Server/VPS endpoint (/api/tts)
    try {
      options?.onStart?.();
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, voiceName: "Mihai" }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.audioBase64) {
          const snd = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
          return new Promise((resolve) => {
            snd.onended = () => {
              options?.onEnd?.();
              resolve(true);
            };
            snd.onerror = () => {
              options?.onEnd?.();
              resolve(false);
            };
            snd.play().catch(() => resolve(false));
          });
        }
      }
    } catch (err) {
      console.warn("[VoiceRouter] Server VPS synthesis failed:", err);
    }

    // 3. Last resort: native browser SpeechSynthesis
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = "ro-RO";
      options?.onStart?.();
      utter.onend = () => options?.onEnd?.();
      utter.onerror = () => options?.onEnd?.();
      window.speechSynthesis.speak(utter);
      return true;
    }

    options?.onEnd?.();
    return false;
  }

  /**
   * Interrupts any active speech playback immediately (barge-in)
   */
  public stopPlayback() {
    piperMihaiWebEngine.stop();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }
}

export const universalVoiceRouter = new APUniversalVoiceRouter();
