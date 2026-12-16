import type { ASREngine } from "./asr-contract";

export class ASRRegistry {
  private engines = new Map<string, ASREngine>();
  private activeId: string | null = null;

  register(engine: ASREngine): void {
    this.engines.set(engine.id, engine);
    if (!this.activeId) {
      this.activeId = engine.id;
    }
  }

  getAll(): ASREngine[] {
    return Array.from(this.engines.values());
  }

  async select(id: string): Promise<void> {
    if (!this.engines.has(id)) {
      throw new Error(`Engine ${id} not registered`);
    }
    this.activeId = id;
  }

  getActive(): ASREngine | null {
    if (!this.activeId) return null;
    return this.engines.get(this.activeId) || null;
  }
}

export const asrRegistry = new ASRRegistry();
