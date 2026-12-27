import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Android (WebView, AudioRecord, serviciu în prim-plan) + LiteRT-LM (modelul Gemma rulat pe telefon).
val apAgentUrl: String = (project.findProperty("apAgentUrl") as String?)?.trim() ?: ""

android {
    namespace = "ro.accesspower.agent"
    compileSdk = 36

    defaultConfig {
        applicationId = "ro.accesspower.agent"
        minSdk = 29
        targetSdk = 35
        testInstrumentationRunner = "ro.accesspower.agent.ProbaRaspunsuri" // doar pentru proba de pe emulator
        versionCode = 6
        versionName = "0.5.0"
        // Doar telefoane moderne (ARM 64): APK-ul e mult mai mic (motorul AI are ~22 MB per arhitectură).
        // apAbi=x86_64: doar pentru proba de pe emulator.
        ndk { abiFilters += listOf((project.findProperty("apAbi") as String?) ?: "arm64-v8a") }
        buildConfigField("String", "AP_AGENT_URL", "\"$apAgentUrl\"")
    }

    buildFeatures { buildConfig = true }

    // Semnare stabilă din CI (dacă există cheia în GitHub Secrets); altfel cheia de test temporară.
    val ksPath = System.getenv("AP_KEYSTORE_PATH")
    signingConfigs {
        if (!ksPath.isNullOrBlank()) {
            create("stable") {
                storeFile = file(ksPath)
                System.getenv("AP_KEYSTORE_TYPE")?.takeIf { it.isNotBlank() }?.let { storeType = it }
                storePassword = System.getenv("AP_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("AP_KEY_ALIAS")
                keyPassword = System.getenv("AP_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        getByName("debug") {
            if (!ksPath.isNullOrBlank()) signingConfig = signingConfigs.getByName("stable")
        }
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    // Motorul Google pentru modele de limbaj pe dispozitiv (Gemma 4, Qwen3). Modelul NU e în APK: se descarcă din aplicație.
    implementation("com.google.ai.edge.litertlm:litertlm-android:0.18.0")
    // Interfața web inclusă în APK, servită de la https://appassets.androidplatform.net
    implementation("androidx.webkit:webkit:1.12.1")
    // Ce e în poze și ce scrie în ele, recunoscut pe telefon; modelele sunt în APK, pozele nu pleacă nicăieri.
    implementation("com.google.mlkit:image-labeling:17.0.9")
    implementation("com.google.mlkit:text-recognition:16.0.1")
}
