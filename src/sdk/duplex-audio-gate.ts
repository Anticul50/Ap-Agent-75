/**
 * Software Echo & Barge-In Gate (02.13 Full-Duplex Communication):
 * Layers adaptive speaker-bleed attenuation and voice-band onset detection on top
 * of WebRTC browser echoCancellation without dropping genuine user barge-in speech.
 * (Physical speaker acoustic echo cancellation remains hardware/OS-dependent.)
 */

export interface DuplexGateState {
  echoFloor: number;
  consecutiveVoiceFrames: number;
  lastBargeInAt: number;
  framesProcessed: number;
  attenuatedFrames: number;
}

export interface DuplexFrameEvaluation {
  rms: number;
  zeroCrossingRate: number;
  threshold: number;
  isSpeechCandidate: boolean;
  isBargeIn: boolean;
  shouldAttenuate: boolean;
  gain: number;
}

export function createDuplexGateState(): DuplexGateState {
  return {
    echoFloor: 0.015,
    consecutiveVoiceFrames: 0,
    lastBargeInAt: 0,
    framesProcessed: 0,
    attenuatedFrames: 0,
  };
}

export function evaluateDuplexFrame(
  samples: Float32Array,
  state: DuplexGateState,
  opts: {
    isOutputPlaying: boolean;
    nowMs?: number;
    minBargeInRms?: number;
    requiredOnsetFrames?: number;
    attenuationGain?: number;
  }
): DuplexFrameEvaluation {
  const now = opts.nowMs ?? Date.now();
  const n = samples.length || 1;
  let sumSq = 0;
  let crossings = 0;
  let prevSign = (samples[0] ?? 0) >= 0;

  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    sumSq += v * v;
    const sign = v >= 0;
    if (i > 0 && sign !== prevSign) crossings += 1;
    prevSign = sign;
  }

  const rms = Math.sqrt(sumSq / n);
  const zeroCrossingRate = crossings / Math.max(1, n - 1);
  state.framesProcessed += 1;

  // Typical speech zero-crossing rate sits roughly in 0.02..0.42
  const voiceLikeZcr = zeroCrossingRate >= 0.015 && zeroCrossingRate <= 0.45;
  const minRms = opts.minBargeInRms ?? 0.042;
  const requiredOnset = opts.requiredOnsetFrames ?? 2;

  if (!opts.isOutputPlaying) {
    state.consecutiveVoiceFrames = rms > 0.02 ? Math.min(10, state.consecutiveVoiceFrames + 1) : 0;
    return {
      rms,
      zeroCrossingRate,
      threshold: 0.02,
      isSpeechCandidate: rms > 0.02 && voiceLikeZcr,
      isBargeIn: false,
      shouldAttenuate: false,
      gain: 1,
    };
  }

  // Track slow speaker-bleed echo floor only when not strongly spiking
  if (rms < Math.max(minRms, state.echoFloor * 2.2)) {
    state.echoFloor = state.echoFloor * 0.92 + rms * 0.08;
  }

  const threshold = Math.max(minRms, state.echoFloor * 1.95);
  const isSpeechCandidate = rms > threshold && voiceLikeZcr;

  if (isSpeechCandidate) {
    state.consecutiveVoiceFrames += 1;
  } else {
    state.consecutiveVoiceFrames = Math.max(0, state.consecutiveVoiceFrames - 1);
  }

  const isBargeIn = state.consecutiveVoiceFrames >= requiredOnset;
  if (isBargeIn) {
    state.lastBargeInAt = now;
  }

  // Keep brief unattenuated window after genuine barge-in
  const recentBargeIn = state.lastBargeInAt > 0 && now - state.lastBargeInAt < 650;
  const shouldAttenuate = !isBargeIn && !recentBargeIn && rms < threshold;
  if (shouldAttenuate) {
    state.attenuatedFrames += 1;
  }

  return {
    rms,
    zeroCrossingRate,
    threshold: Number(threshold.toFixed(4)),
    isSpeechCandidate,
    isBargeIn,
    shouldAttenuate,
    gain: shouldAttenuate ? (opts.attenuationGain ?? 0.18) : 1,
  };
}
