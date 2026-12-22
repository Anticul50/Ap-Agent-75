/**
 * AP AGENT — WEBVIEW ↔ KOTLIN NATIVE TRANSPORT ADAPTER (APS-ANDROID-NATIVE-017)
 *
 * Implements the TypeScript WebView transport client (`apNativeBridge`) for APWebNativeBridge (module 017).
 * Connects the existing AURA web UI via `WebViewCompat.addWebMessageListener` (`APNative`) without
 * altering existing `window.APNative` Java bridge typings declared in `src/platform/native-bridge.ts`.
 */

export type APNativeCommand =
  | "getStatus"
  | "startVoice"
  | "stopVoice"
  | "interrupt"
  | "submitText"
  | "repeatLastResponse";

export type APNativeResponse = {
  id: string;
  success: boolean;
  data?: Record<string, unknown>;
  error?: string;
};

export type APNativeEvent = {
  type: string;
  state?: string;
  text?: string;
  message?: string;
  availableRamMB?: number;
};

export interface APAndroidTransport {
  postMessage(message: string): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

function getTransport(): APAndroidTransport | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { APNative?: APAndroidTransport }).APNative;
}

export class APNativeBridge {
  private pending = new Map<
    string,
    {
      resolve: (value: APNativeResponse) => void;
      reject: (error: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  private listeners = new Set<(event: APNativeEvent) => void>();
  private attached = false;

  isAndroidNative(): boolean {
    const transport = getTransport();
    return typeof transport?.postMessage === "function";
  }

  private handleReply = (event: MessageEvent): void => {
    try {
      const response = JSON.parse(String(event.data)) as APNativeResponse;
      const request = this.pending.get(response.id);
      if (!request) return;

      clearTimeout(request.timer);
      this.pending.delete(response.id);

      if (response.success) {
        request.resolve(response);
      } else {
        request.reject(new Error(response.error ?? "Comandă nativă eșuată"));
      }
    } catch {
      // Mesaj invalid ignorat controlat.
    }
  };

  private handleEvent = (event: MessageEvent): void => {
    try {
      const data = JSON.parse(String(event.data)) as APNativeEvent;
      if (typeof data.type !== "string") return;

      for (const listener of this.listeners) {
        listener(data);
      }
    } catch {
      // Mesaj invalid ignorat controlat.
    }
  };

  attach(): boolean {
    if (!this.isAndroidNative()) {
      return false;
    }
    if (this.attached) {
      return true;
    }

    const transport = getTransport();
    if (!transport) return false;

    transport.onmessage = this.handleReply;
    window.addEventListener("message", this.handleEvent);
    this.attached = true;
    return true;
  }

  async send(
    command: APNativeCommand,
    payload: Record<string, unknown> = {},
    timeoutMs = 30_000
  ): Promise<APNativeResponse> {
    if (!this.attach()) {
      throw new Error("Runtime Android nativ indisponibil");
    }

    const transport = getTransport();
    if (!transport) {
      throw new Error("Runtime Android nativ indisponibil");
    }

    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Comanda nativă a expirat"));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });

      try {
        transport.postMessage(
          JSON.stringify({
            ...payload,
            id,
            command,
          })
        );
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  getStatus() {
    return this.send("getStatus");
  }

  startVoice() {
    return this.send("startVoice");
  }

  stopVoice() {
    return this.send("stopVoice");
  }

  interrupt() {
    return this.send("interrupt");
  }

  submitText(text: string) {
    return this.send("submitText", { text });
  }

  repeatLastResponse() {
    return this.send("repeatLastResponse");
  }

  subscribe(listener: (event: APNativeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  detach(): void {
    const transport = getTransport();
    if (transport) {
      transport.onmessage = null;
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("message", this.handleEvent);
    }
    for (const request of this.pending.values()) {
      clearTimeout(request.timer);
      request.reject(new Error("Conexiunea nativă a fost închisă"));
    }
    this.pending.clear();
    this.listeners.clear();
    this.attached = false;
  }
}

export const apNativeBridge = new APNativeBridge();
