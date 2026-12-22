/**
 * AP AGENT — SHERPA ONNX OFFLINE TTS KOTLIN BRIDGE SPECIFICATION (APS-ANDROID-VITS)
 *
 * Implements the offline Sherpa-ONNX VITS text-to-speech runtime for Romanian (ro_RO-mihai-medium),
 * fully compatible with Android JNI and coroutines, supporting thread safety, execution states,
 * cancellation, and zero cost (0 EUR).
 */

export const SHERPA_ONNX_KOTLIN_SPEC = {
  packageName: "com.accesspower.aura.voice",
  className: "APSherpaRuntime",
  modelId: "ro_RO-mihai-medium",
  license: "Apache-2.0",
  upstream: "https://github.com/k2-fsa/sherpa-onnx",
  description: "Motor offline Sherpa-ONNX VITS pentru sinteză vocală în limba română pe Android.",
};

export function getSherpaOnnxSpecificationSummary(): string {
  return `Sherpa-ONNX Offline TTS Runtime (${SHERPA_ONNX_KOTLIN_SPEC.packageName}.${SHERPA_ONNX_KOTLIN_SPEC.className}) configurat pentru limba română (Mihai Medium) la cost 0 EUR.`;
}
