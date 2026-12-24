plugins {
    id("com.android.application")
}

android {
    namespace = "com.vivek.attendancehub"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.vivek.attendancehub"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
}
