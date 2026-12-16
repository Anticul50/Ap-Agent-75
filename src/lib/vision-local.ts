/**
 * Analizor local de mișcare optică pe cadre Canvas (64×48 tonuri de gri).
 * NU folosește MediaPipe (@mediapipe/tasks-vision) și nici repere neurale de față/mână.
 *
 * Detectează euristic mișcarea direcțională în regiunea centrală vs. zona periferică:
 * - NOD_YES: oscilație verticală în ROI -> Confirmă / Citește
 * - SHAKE_NO: oscilație orizontală în ROI -> Anulează / Oprește redarea
 * - WAVE_NEXT: energie periferică susținută -> Comută modulul activ
 * - HOLD_ACTIVATE: mișcare bruscă după repaus -> Activează microfonul
 */

export type AssistiveGestureType =
  | "NOD_YES"
  | "SHAKE_NO"
  | "WAVE_NEXT"
  | "HOLD_ACTIVATE";

export interface GestureEvent {
  type: AssistiveGestureType;
  label: string;
  confidence: number; // 0..1
  timestamp: string;
}

export interface VisionMotionMetrics {
  dx: number; // horizontal motion (-1..1)
  dy: number; // vertical motion (-1..1)
  energy: number; // overall frame motion 0..1
  peripheralEnergy: number; // outer-zone wave energy 0..1
  fps: number;
}

export interface LocalVisionOptions {
  sensitivity?: number; // 0.5..2.0, default 1.0
  cooldownMs?: number; // min interval between triggers, default 1700ms
  onGesture?: (event: GestureEvent) => void;
  onMetrics?: (metrics: VisionMotionMetrics) => void;
  onError?: (message: string) => void;
}

const GESTURE_LABELS: Record<AssistiveGestureType, string> = {
  NOD_YES: "Aprobare din cap (Confirmă)",
  SHAKE_NO: "Mișcare laterală (Anulează / Oprește)",
  WAVE_NEXT: "Gest mână (Următorul element)",
  HOLD_ACTIVATE: "Gest focalizat (Activează microfon)",
};

export class LocalVisionEngine {
  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private prevFrame: Uint8ClampedArray | null = null;
  private rafId: number | null = null;
  private running = false;

  private readonly width = 64;
  private readonly height = 48;

  private options: Required<Pick<LocalVisionOptions, "sensitivity" | "cooldownMs">> &
    Omit<LocalVisionOptions, "sensitivity" | "cooldownMs">;

  private lastGestureAt = 0;
  private historyDx: number[] = [];
  private historyDy: number[] = [];
  private historyPeripheral: number[] = [];
  private lastFrameTs = 0;
  private stillStreak = 0;
  private burstPending = false;

  constructor(options: LocalVisionOptions = {}) {
    this.options = {
      sensitivity: options.sensitivity ?? 1.0,
      cooldownMs: options.cooldownMs ?? 1700,
      onGesture: options.onGesture,
      onMetrics: options.onMetrics,
      onError: options.onError,
    };
  }

  public setSensitivity(val: number): void {
    this.options.sensitivity = Math.min(2.2, Math.max(0.4, val));
  }

  public async start(videoElement: HTMLVideoElement): Promise<boolean> {
    if (this.running) return true;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      this.options.onError?.("Camera frontală nu este disponibilă în acest browser.");
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: 320 },
          height: { ideal: 240 },
        },
        audio: false,
      });

      this.stream = stream;
      this.videoEl = videoElement;
      videoElement.srcObject = stream;
      await videoElement.play().catch(() => {});

      const canvas = document.createElement("canvas");
      canvas.width = this.width;
      canvas.height = this.height;
      this.canvasEl = canvas;
      this.ctx = canvas.getContext("2d", { willReadFrequently: true });

      this.prevFrame = null;
      this.historyDx = [];
      this.historyDy = [];
      this.historyPeripheral = [];
      this.running = true;
      this.lastFrameTs = performance.now();

      this.loop();
      return true;
    } catch (err: any) {
      const msg =
        err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError"
          ? "Accesul la camera frontală a fost refuzat. Permite camera din browser pentru gesturi asistive."
          : "Nu s-a putut porni camera frontală pentru recunoașterea gesturilor.";
      this.options.onError?.(msg);
      this.stop();
      return false;
    }
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl = null;
    }
    this.prevFrame = null;
  }

  public triggerGesture(type: AssistiveGestureType, confidence = 0.94): void {
    const now = performance.now();
    if (now - this.lastGestureAt < 500) return;
    this.lastGestureAt = now;

    this.options.onGesture?.({
      type,
      label: GESTURE_LABELS[type],
      confidence: Number(confidence.toFixed(2)),
      timestamp: new Date().toLocaleTimeString("ro-RO", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    });
  }

  private loop = (): void => {
    if (!this.running || !this.videoEl || !this.ctx || !this.canvasEl) return;

    const now = performance.now();
    const dt = now - this.lastFrameTs;

    // Sample at ~15 fps to keep CPU low on mobile
    if (dt >= 65 && this.videoEl.readyState >= 2) {
      const fps = Math.round(1000 / Math.max(16, dt));
      this.lastFrameTs = now;

      this.ctx.drawImage(this.videoEl, 0, 0, this.width, this.height);
      const imageData = this.ctx.getImageData(0, 0, this.width, this.height).data;

      if (this.prevFrame) {
        this.analyzeMotion(imageData, this.prevFrame, fps, now);
      }

      if (!this.prevFrame) {
        this.prevFrame = new Uint8ClampedArray(imageData.length);
      }
      this.prevFrame.set(imageData);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private analyzeMotion(
    curr: Uint8ClampedArray,
    prev: Uint8ClampedArray,
    fps: number,
    now: number
  ): void {
    const w = this.width;
    const h = this.height;
    const sens = this.options.sensitivity;

    let totalDiff = 0;
    let peripheralDiff = 0;
    let peripheralCount = 0;
    let centerDiff = 0;
    let centerCount = 0;

    let topHalfDiff = 0;
    let bottomHalfDiff = 0;
    let leftHalfDiff = 0;
    let rightHalfDiff = 0;

    const roiXMin = Math.floor(w * 0.25);
    const roiXMax = Math.floor(w * 0.75);
    const roiYMin = Math.floor(h * 0.15);
    const roiYMax = Math.floor(h * 0.85);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const lumCurr = 0.299 * curr[i]! + 0.587 * curr[i + 1]! + 0.114 * curr[i + 2]!;
        const lumPrev = 0.299 * prev[i]! + 0.587 * prev[i + 1]! + 0.114 * prev[i + 2]!;
        const diff = Math.abs(lumCurr - lumPrev);

        const active = diff > 16 / sens ? diff : 0;
        totalDiff += active;

        const inCenter = x >= roiXMin && x <= roiXMax && y >= roiYMin && y <= roiYMax;
        if (inCenter) {
          centerDiff += active;
          centerCount++;
          if (y < h / 2) topHalfDiff += active;
          else bottomHalfDiff += active;
          if (x < w / 2) leftHalfDiff += active;
          else rightHalfDiff += active;
        } else {
          peripheralDiff += active;
          peripheralCount++;
        }
      }
    }

    const totalPixels = w * h;
    const energy = Math.min(1, (totalDiff / (totalPixels * 45)) * sens);
    const peripheralEnergy = Math.min(
      1,
      (peripheralDiff / (Math.max(1, peripheralCount) * 40)) * sens
    );
    const centerEnergy = Math.min(
      1,
      (centerDiff / (Math.max(1, centerCount) * 42)) * sens
    );

    const dx = Math.max(-1, Math.min(1, ((rightHalfDiff - leftHalfDiff) / (centerDiff + 1)) * 2.2));
    const dy = Math.max(-1, Math.min(1, ((bottomHalfDiff - topHalfDiff) / (centerDiff + 1)) * 2.2));

    this.options.onMetrics?.({
      dx: Number(dx.toFixed(2)),
      dy: Number(dy.toFixed(2)),
      energy: Number(energy.toFixed(2)),
      peripheralEnergy: Number(peripheralEnergy.toFixed(2)),
      fps,
    });

    this.historyDx.push(dx);
    this.historyDy.push(dy);
    this.historyPeripheral.push(peripheralEnergy);
    if (this.historyDx.length > 14) this.historyDx.shift();
    if (this.historyDy.length > 14) this.historyDy.shift();
    if (this.historyPeripheral.length > 10) this.historyPeripheral.shift();

    if (now - this.lastGestureAt < this.options.cooldownMs) {
      return;
    }

    const highPeriphFrames = this.historyPeripheral.filter((e) => e > 0.36).length;
    if (highPeriphFrames >= 4 && peripheralEnergy > centerEnergy * 1.15) {
      this.emitClassifiedGesture("WAVE_NEXT", Math.min(0.96, 0.72 + peripheralEnergy * 0.25), now);
      return;
    }

    if (centerEnergy > 0.16 && this.historyDx.length >= 8) {
      const signChangesX = countSignChanges(this.historyDx, 0.18);
      const signChangesY = countSignChanges(this.historyDy, 0.18);

      const ampX = amplitude(this.historyDx);
      const ampY = amplitude(this.historyDy);

      if (signChangesY >= 2 && ampY > ampX * 1.15 && ampY > 0.45) {
        this.emitClassifiedGesture("NOD_YES", Math.min(0.95, 0.7 + ampY * 0.2), now);
        return;
      }
      if (signChangesX >= 2 && ampX > ampY * 1.15 && ampX > 0.45) {
        this.emitClassifiedGesture("SHAKE_NO", Math.min(0.95, 0.7 + ampX * 0.2), now);
        return;
      }
    }

    if (energy < 0.05) {
      this.stillStreak++;
      if (this.stillStreak >= 18) this.burstPending = true;
    } else if (this.burstPending && energy > 0.32 && peripheralEnergy < 0.25) {
      this.stillStreak = 0;
      this.burstPending = false;
      this.emitClassifiedGesture("HOLD_ACTIVATE", 0.86, now);
    } else {
      this.stillStreak = 0;
      this.burstPending = false;
    }
  }

  private emitClassifiedGesture(
    type: AssistiveGestureType,
    confidence: number,
    now: number
  ): void {
    this.lastGestureAt = now;
    this.historyDx = [];
    this.historyDy = [];
    this.historyPeripheral = [];
    this.stillStreak = 0;
    this.burstPending = false;

    this.options.onGesture?.({
      type,
      label: GESTURE_LABELS[type],
      confidence: Number(confidence.toFixed(2)),
      timestamp: new Date().toLocaleTimeString("ro-RO", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    });
  }
}

function countSignChanges(values: number[], deadzone: number): number {
  let lastSign = 0;
  let changes = 0;
  for (const v of values) {
    if (Math.abs(v) < deadzone) continue;
    const sign = v > 0 ? 1 : -1;
    if (lastSign !== 0 && sign !== lastSign) {
      changes++;
    }
    lastSign = sign;
  }
  return changes;
}

function amplitude(values: number[]): number {
  if (values.length === 0) return 0;
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return max - min;
}
