plugins {
    id("com.android.application")
}

// Fără biblioteci externe: doar Android (WebView, AudioRecord, serviciu în prim-plan).
val apAgentUrl: String = (project.findProperty("apAgentUrl") as String?)?.trim() ?: ""

android {
    namespace = "ro.accesspower.agent"
    compileSdk = 35

    defaultConfig {
        applicationId = "ro.accesspower.agent"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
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
