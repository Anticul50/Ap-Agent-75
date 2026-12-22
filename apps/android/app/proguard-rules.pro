# AP Agent AURA
# Native Runtime Protection (Sherpa-ONNX & Piper Phonemize JNI contracts)
-keepclasseswithmembernames class * {
    native <methods>;
}
-keep class com.k2fsa.sherpa.onnx.** {
    *;
}
-keep class com.github.csukuangfj.piper.phonemize.** {
    *;
}
-keep class com.accesspower.aura.voice.** {
    *;
}
-keep class com.accesspower.aura.performance.** {
    *;
}
-keep class com.accesspower.aura.benchmark.** {
    *;
}
-keep class com.accesspower.aura.finance.** {
    *;
}
-keep class com.accesspower.aura.accessibility.** {
    *;
}
-keep class com.accesspower.aura.testing.** {
    *;
}
-keep class com.accesspower.aura.release.** {
    *;
}
-keep class com.accesspower.aura.voice.protection.** {
    *;
}
-keep class com.accesspower.aura.universal.** {
    *;
}
-keepattributes Signature
-keepattributes InnerClasses
-keepattributes EnclosingMethod
-keepattributes *Annotation*
