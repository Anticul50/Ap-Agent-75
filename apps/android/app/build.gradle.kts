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
        versionCode = 2
        versionName = "0.2.0"
        buildConfigField("String", "AP_AGENT_URL", "\"$apAgentUrl\"")
    }

    buildFeatures { buildConfig = true }

    buildTypes {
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
}
