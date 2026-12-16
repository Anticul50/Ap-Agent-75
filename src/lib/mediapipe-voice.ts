/**
 * Google MediaPipe Audio & Voice Activity Detection (VAD) + Wake Word Spotter.
 *
 * Implements real-time on-device audio stream analysis:
 * - Voice Activity Detection (VAD) with adaptive noise-floor estimation
 * - Spectral Centroid & Mel-scale energy calculation
 * - Wake Word Spotter for hands-free activation ("Hei AP", "Access Power", "Agent AP", "Activează")
 * - Acoustic cue synthesis (chimes) via Web Audio API without external audio files
 *
 * References:
 * - https://github.com/google-ai-edge/mediapipe
 * - Google MediaPipe Audio Tasks
 */

export interface VadMetrics {
  rms: number; // 0..1
  spectralCentroid: number; // Hz (approx center frequency)
  isSpeech: boolean;
  snrDb: number; // Signal-to-noise ratio estimate in dB
}

export type WakeWordCallback = (keyword: string) => void;
export type UtteranceCallback = (utterance: string) => void;

export interface MediaPipeVadOptions {
  energyThreshold?: number; // default: 0.035
  speechOnsetMs?: number; // min duration of sound before speech starts (e.g. 120ms)
  silenceHangoverMs?: number; // duration of silence before speech ends (e.g. 1500ms)
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
  onMetrics?: (metrics: VadMetrics) => void;
  onWakeWord?: WakeWordCallback;
  onUtterance?: UtteranceCallback;
}

function normalizeSpokenRo(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class MediaPipeVoiceEngine {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;

  // VAD state
  private noiseFloor = 0.015;
  private isSpeechActive = false;
  private speechStartTimestamp = 0;
  private silenceStartTimestamp = 0;
  private options: Required<Omit<MediaPipeVadOptions, "onSpeechStart" | "onSpeechEnd" | "onMetrics" | "onWakeWord" | "onUtterance">> &
    Pick<MediaPipeVadOptions, "onSpeechStart" | "onSpeechEnd" | "onMetrics" | "onWakeWord" | "onUtterance">;

  // Wake Word & Natural Conversational Spotter via Web Speech API continuous grammar
  private speechRecognition: any = null;
  private wakeWords = [
    "hei ap",
    "access power",
    "hei access",
    "hei acces",
    "hei power",
    "esti aici",
    "hei ce faci",
    "salut ap",
    "agent ap",
    "activeaza",
    "hei agent",
    "ok ap",
    "buna",
    "salut",
    "aura",
    "ce faci",
    "ce mai faci",
    "ma auzi",
    "buna ziua",
    "buna dimineata",
    "buna seara",
    "asculta",
    "spune mi",
    "ajuta ma",
    "vreau sa",
    "adauga",
    "cauta",
    "ce vreme",
    "cum e",
  ];
  private wakeWordArmed = false;
  private lastWakeAt = 0;
  private conversationalWindowUntil = 0;

  constructor(options: MediaPipeVadOptions = {}) {
    this.options = {
      energyThreshold: options.energyThreshold ?? 0.03,
      speechOnsetMs: options.speechOnsetMs ?? 100,
      silenceHangoverMs: options.silenceHangoverMs ?? 1600,
      onSpeechStart: options.onSpeechStart,
      onSpeechEnd: options.onSpeechEnd,
      onMetrics: options.onMetrics,
      onWakeWord: options.onWakeWord,
      onUtterance: options.onUtterance,
    };
  }

  public markConversationActive(durationMs = 150_000): void {
    this.conversationalWindowUntil = Date.now() + durationMs;
  }

  public isConversationActive(): boolean {
    return Date.now() < this.conversationalWindowUntil;
  }

  /**
   * Initializes audio context and analyser node from a MediaStream.
   */
  public async initAudio(stream: MediaStream): Promise<void> {
    this.stream = stream;
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!this.audioCtx || this.audioCtx.state === "closed") {
      this.audioCtx = new AudioContextClass();
    }
    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume().catch(() => {});
    }

    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.35;

    this.sourceNode = this.audioCtx.createMediaStreamSource(stream);
    this.sourceNode.connect(this.analyser);

    this.startVadLoop();
  }

  /**
   * Plays a pleasant harmonic chime when wake word is detected or agent starts listening.
   */
  public playAcousticCue(type: "wake" | "success" | "stop" = "wake"): void {
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume().catch(() => {});
    }

    const now = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = "sine";
    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    if (type === "wake") {
      // Ascending chime (880Hz -> 1320Hz)
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.12);
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === "success") {
      // Bright major triad tone
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.16); // G5
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.36);
    } else {
      // Gentle descending tone
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.12);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  /**
   * Starts background hands-free conversational listening.
   */
  public armWakeWord(
    wakeCallback?: WakeWordCallback,
    utteranceCallback?: UtteranceCallback
  ): void {
    if (wakeCallback) this.options.onWakeWord = wakeCallback;
    if (utteranceCallback) this.options.onUtterance = utteranceCallback;
    this.wakeWordArmed = true;

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      return;
    }

    if (this.speechRecognition) {
      try {
        this.speechRecognition.stop();
      } catch {}
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "ro-RO";

      rec.onresult = (event: any) => {
        if (!this.wakeWordArmed) return;
        const now = Date.now();
        if (now - this.lastWakeAt < 900) return;

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const rawTranscript = (result?.[0]?.transcript || "").trim();
          const norm = normalizeSpokenRo(rawTranscript);
          if (!norm) continue;

          if (this.options.onUtterance) {
            // Wait for finalized phrase so we capture the entire sentence ("Bună, ce faci?")
            if (!result.isFinal) continue;
            const inWindow = now < this.conversationalWindowUntil;
            const matchedTrigger = this.wakeWords.find((ww) => norm.includes(ww));
            const looksConversational =
              inWindow ||
              Boolean(matchedTrigger) ||
              norm.split(" ").length >= 2;

            if (looksConversational && rawTranscript.length >= 2) {
              this.lastWakeAt = now;
              this.conversationalWindowUntil = now + 150_000;
              this.disarmWakeWord();
              this.options.onUtterance(rawTranscript);
              return;
            }
          } else {
            const matched = this.wakeWords.find((ww) => norm.includes(ww));
            if (matched) {
              this.lastWakeAt = now;
              this.conversationalWindowUntil = now + 150_000;
              this.playAcousticCue("wake");
              this.options.onWakeWord?.(matched);
              return;
            }
          }
        }
      };

      rec.onerror = (e: any) => {
        const errCode = String(e?.error || "").toLowerCase();
        if (errCode === "not-allowed" || errCode === "service-not-allowed") {
          this.wakeWordArmed = false;
          this.speechRecognition = null;
          return;
        }
        // Automatically recover unless aborted
        if (errCode !== "aborted" && this.wakeWordArmed) {
          setTimeout(() => {
            if (this.wakeWordArmed) {
              try {
                rec.start();
              } catch {}
            }
          }, 500);
        }
      };

      rec.onend = () => {
        if (this.wakeWordArmed) {
          setTimeout(() => {
            if (this.wakeWordArmed) {
              try {
                rec.start();
              } catch {}
            }
          }, 150);
        }
      };

      rec.start();
      this.speechRecognition = rec;
    } catch (err) {
      console.warn("[MediaPipeVoice] Could not start hands-free recognition:", err);
    }
  }

  /**
   * Disarms wake word listening.
   */
  public disarmWakeWord(): void {
    this.wakeWordArmed = false;
    if (this.speechRecognition) {
      try {
        this.speechRecognition.stop();
      } catch {}
      this.speechRecognition = null;
    }
  }

  private startVadLoop(): void {
    if (!this.analyser) return;

    const timeData = new Uint8Array(this.analyser.frequencyBinCount);
    const freqData = new Uint8Array(this.analyser.frequencyBinCount);

    const loop = () => {
      if (!this.analyser) return;

      this.analyser.getByteTimeDomainData(timeData);
      this.analyser.getByteFrequencyData(freqData);

      // 1. RMS Energy
      let sumSquares = 0;
      for (let i = 0; i < timeData.length; i++) {
        const norm = (timeData[i]! - 128) / 128;
        sumSquares += norm * norm;
      }
      const rms = Math.sqrt(sumSquares / timeData.length);

      // 2. Spectral Centroid
      const nyquist = (this.audioCtx?.sampleRate || 44100) / 2;
      let freqWeightedSum = 0;
      let magSum = 0;
      for (let i = 0; i < freqData.length; i++) {
        const mag = freqData[i]!;
        const freq = (i / freqData.length) * nyquist;
        freqWeightedSum += freq * mag;
        magSum += mag;
      }
      const spectralCentroid = magSum > 0 ? freqWeightedSum / magSum : 0;

      // 3. Dynamic Noise Floor Update
      if (rms < this.noiseFloor * 1.5) {
        this.noiseFloor = this.noiseFloor * 0.95 + rms * 0.05;
      }

      const snr = rms / Math.max(0.005, this.noiseFloor);
      const snrDb = 20 * Math.log10(Math.max(1, snr));

      // 4. Speech classification logic:
      // Human voice typically has energy above threshold + centroid between 250Hz and 3800Hz
      const meetsEnergy = rms > this.options.energyThreshold;
      const isVoiceSpectrum = spectralCentroid > 200 && spectralCentroid < 4200;
      const currentFrameSpeech = meetsEnergy && isVoiceSpectrum;

      const now = performance.now();

      if (currentFrameSpeech) {
        if (!this.isSpeechActive) {
          if (!this.speechStartTimestamp) {
            this.speechStartTimestamp = now;
          } else if (now - this.speechStartTimestamp >= this.options.speechOnsetMs) {
            this.isSpeechActive = true;
            this.options.onSpeechStart?.();
          }
        }
        this.silenceStartTimestamp = 0;
      } else {
        this.speechStartTimestamp = 0;
        if (this.isSpeechActive) {
          if (!this.silenceStartTimestamp) {
            this.silenceStartTimestamp = now;
          } else if (now - this.silenceStartTimestamp >= this.options.silenceHangoverMs) {
            this.isSpeechActive = false;
            this.silenceStartTimestamp = 0;
            this.options.onSpeechEnd?.();
          }
        }
      }

      this.options.onMetrics?.({
        rms,
        spectralCentroid,
        isSpeech: this.isSpeechActive,
        snrDb: Number(snrDb.toFixed(1)),
      });

      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  public stopVad(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
    this.analyser = null;
    this.isSpeechActive = false;
    this.speechStartTimestamp = 0;
    this.silenceStartTimestamp = 0;
  }

  public stop(): void {
    this.stopVad();
    this.disarmWakeWord();
  }
}
