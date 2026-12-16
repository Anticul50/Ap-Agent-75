export type VoicePhase =
  | "unavailable"
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "working"
  | "speaking"
  | "confirming"
  | "stopping"
  | "error";

export interface VoiceSessionState {
  phase: VoicePhase;
  connected: boolean;
  muted: boolean;
  caption: string;
  error: string | null;
}

export interface VoiceRuntime {
  readonly available: boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
  interrupt(): Promise<void>;
  setMuted(muted: boolean): Promise<void>;
  sendText(text: string): Promise<void>;
  getState(): VoiceSessionState;
  subscribe(
    listener: (state: VoiceSessionState) => void
  ): () => void;
  dispose(): Promise<void>;
}

export interface VoiceMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
}

export interface VoicePreferences {
  language: string;
  speechRate: number;
  theme: "dark" | "light";
  captions: boolean;
  reducedMotion: boolean;
  allowExternalProviders: boolean;
  allowPaidProviders: boolean;
}

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  language: "ro-RO",
  speechRate: 1,
  theme: "dark",
  captions: true,
  reducedMotion: false,
  allowExternalProviders: false,
  allowPaidProviders: false,
};
