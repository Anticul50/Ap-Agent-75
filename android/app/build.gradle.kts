plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "ro.accesspower.agent"
    compileSdk = 35

    defaultConfig {
        applicationId = "ro.accesspower.agent"
        minSdk = 29 // Android 10+ (opt-in Samsung Galaxy A34 Android 14/15)
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
    }
}

dependencies {
    // Google ADK Kotlin + On-Device LiteRT LLM (Samsung Galaxy A34)
    implementation("com.google.adk:google-adk-kotlin-core:2.0.0")
    implementation("com.google.adk:google-adk-kotlin-litertlm:2.0.0")

    // Jetpack Glance Home Screen Widgets (Material 3 Dynamic Color)
    implementation("androidx.glance:glance-appwidget:1.1.0")
    implementation("androidx.glance:glance-material3:1.1.0")

    // Google Tink Client-Side AEAD Encryption
    implementation("com.google.crypto.tink:tink-android:1.16.0")

    // Google ML Kit Text Recognition (Romanian / Latin OCR) + MediaPipe Vision
    implementation("com.google.mlkit:text-recognition:16.0.1")
    implementation("com.google.mediapipe:tasks-vision:0.10.20")

    // Room + SQLite Persistent Memory Engine (15 cognitive layers)
    val roomVersion = "2.6.1"
    implementation("androidx.room:room-runtime:$roomVersion")
    implementation("androidx.room:room-ktx:$roomVersion")
    ksp("androidx.room:room-compiler:$roomVersion")

    // Jetpack Compose & AndroidX Core
    implementation(platform("androidx.compose:compose-bom:2025.02.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
}
