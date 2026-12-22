#include <jni.h>
#include <android/log.h>

#define AP_TAG "APNativeRuntime"

extern "C"
JNIEXPORT jboolean JNICALL
Java_com_accesspower_aura_voice_APNativeDiagnostics_nativeRuntimeAvailable(
    JNIEnv* env,
    jobject instance) {
    (void)env;
    (void)instance;
    return JNI_TRUE;
}

extern "C"
JNIEXPORT jstring JNICALL
Java_com_accesspower_aura_voice_APNativeDiagnostics_nativeArchitecture(
    JNIEnv* env,
    jobject instance) {
    (void)instance;
#if defined(__aarch64__)
    return env->NewStringUTF("arm64-v8a");
#elif defined(__arm__)
    return env->NewStringUTF("armeabi-v7a");
#elif defined(__x86_64__)
    return env->NewStringUTF("x86_64");
#else
    return env->NewStringUTF("unknown");
#endif
}

extern "C"
JNIEXPORT jint JNICALL
JNI_OnLoad(
    JavaVM* vm,
    void* reserved) {
    (void)vm;
    (void)reserved;
    __android_log_print(
        ANDROID_LOG_INFO,
        AP_TAG,
        "AP Native Diagnostics loaded"
    );
    return JNI_VERSION_1_6;
}
