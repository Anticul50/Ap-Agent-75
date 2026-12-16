import type {
  VADFrame,
  SpeechSegment
} from "./vad-contract";

export class AudioMetrics {

  private processedFrames = 0;

  private detectedSegments = 0;

  private speechProbabilitySum = 0;

  private totalSpeechMs = 0;

  private maxSpeechProbability = 0;

  private misfires = 0;

  private startedAt = performance.now();

  recordFrame(frame: VADFrame): void {

    this.processedFrames++;

    this.speechProbabilitySum +=
      frame.speechProbability;

    this.maxSpeechProbability = Math.max(

      this.maxSpeechProbability,

      frame.speechProbability

    );

  }

  recordSegment(
    segment: SpeechSegment
  ): void {

    this.detectedSegments++;

    this.totalSpeechMs += segment.durationMs;

  }

  recordMisfire(): void {

    this.misfires++;

  }

  getMetrics() {

    return {

      engine: "silero-vad-v5",

      sessionDurationMs:
        performance.now() - this.startedAt,

      processedFrames:
        this.processedFrames,

      detectedSegments:
        this.detectedSegments,

      meanSpeechProbability:
        this.processedFrames > 0
          ? this.speechProbabilitySum /
              this.processedFrames
          : null,

      maxSpeechProbability:
        this.processedFrames > 0
          ? this.maxSpeechProbability
          : null,

      totalSpeechMs:
        this.totalSpeechMs,

      misfires:
        this.misfires

    };

  }

  reset(): void {

    this.processedFrames = 0;

    this.detectedSegments = 0;

    this.speechProbabilitySum = 0;

    this.totalSpeechMs = 0;

    this.maxSpeechProbability = 0;

    this.misfires = 0;

    this.startedAt = performance.now();

  }

}

export const audioMetrics =
  new AudioMetrics();
