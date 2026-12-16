export type VoiceAgentState =
  | "IDLE"
  | "LISTENING"
  | "PROCESSING"
  | "SPEAKING"
  | "STOPPED";

type Listener = (state: VoiceAgentState) => void;

class GlobalStop {
  private state: VoiceAgentState = "IDLE";
  private epoch = 0;
  private sessionController = new AbortController();
  private listeners = new Set<Listener>();

  getState(): VoiceAgentState {
    return this.state;
  }

  getEpoch(): number {
    return this.epoch;
  }

  getSignal(): AbortSignal {
    return this.sessionController.signal;
  }

  isHalted(): boolean {
    return this.state === "STOPPED";
  }

  isListening(): boolean {
    return this.state === "LISTENING";
  }

  isProcessing(): boolean {
    return this.state === "PROCESSING";
  }

  isSpeaking(): boolean {
    return this.state === "SPEAKING";
  }

  private notify(): void {
    const snapshot = this.state;
    this.listeners.forEach(listener => listener(snapshot));
  }

  halt(): void {
    if (this.state === "STOPPED") {
      return;
    }
    this.state = "STOPPED";
    this.epoch += 1;
    this.sessionController.abort(
      new DOMException("Global STOP active", "AbortError")
    );
    this.notify();
  }

  resume(nextState: Exclude<VoiceAgentState, "STOPPED"> = "IDLE"): VoiceAgentState {
    this.epoch += 1;
    this.sessionController = new AbortController();
    this.state = nextState;
    this.notify();
    return this.state;
  }

  setState(nextState: VoiceAgentState): boolean {
    if (nextState === "STOPPED") {
      this.halt();
      return true;
    }

    // Nu permitem tranziții implicite din STOPPED fără reluare autorizată prin resume()
    if (this.state === "STOPPED") {
      return false;
    }

    if (this.state === nextState) {
      return true;
    }

    this.state = nextState;
    this.notify();
    return true;
  }

  setHalted(halted: boolean): void {
    if (halted) {
      this.halt();
    } else if (this.state === "STOPPED") {
      this.resume("IDLE");
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const globalStop = new GlobalStop();
