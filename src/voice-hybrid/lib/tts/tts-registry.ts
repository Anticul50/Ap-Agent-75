import type { TTSEngine } from "./tts-contract";
import { supertonicEngine } from "./supertonic-engine";

export class TTSRegistry {
  private engines = new Map<string, TTSEngine>();
  private activeId: string | null = null;

  constructor() {
    this.register(supertonicEngine);
  }

  register(engine: TTSEngine): void {
    this.engines.set(engine.id, engine);
    if (!this.activeId) {
      this.activeId = engine.id;
    }
  }

  getAll(): TTSEngine[] {
    return Array.from(this.engines.values());
  }

  async select(id: string): Promise<void> {
    if (!this.engines.has(id)) {
      throw new Error(`TTS Engine ${id} not registered`);
    }
    this.activeId = id;
  }

  getActive(): TTSEngine | null {
    if (!this.activeId) return null;
    return this.engines.get(this.activeId) || null;
  }
}

export const ttsRegistry = new TTSRegistry();
