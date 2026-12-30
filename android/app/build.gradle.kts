plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.reyhaan07.aiscroll"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.reyhaan07.aiscroll"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        // MediaPipe has no x86 version. Recent x86 emulators can run the ARM one.
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }
    buildFeatures { buildConfig = true }
    // Google Play Protect blocks apps with an accessibility service when they are installed from a browser or
    // file app. So there is also a version without it, which only moves its own practice page.
    flavorDimensions += "reach"
    productFlavors {
        create("full") {
            dimension = "reach"
            buildConfigField("boolean", "CONTROLS_APPS", "true")
        }
        create("practice") {
            dimension = "reach"
            applicationIdSuffix = ".practice"
            buildConfigField("boolean", "CONTROLS_APPS", "false")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            // Replace with your own key before publishing to Google Play.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    // The hand model is shared with the web and desktop apps.
    sourceSets["main"].assets.srcDir("../../assets")
    androidResources { noCompress += "task" }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions.unitTests.all { it.systemProperty("fixtures", rootDir.resolve("../fixtures").path) }
}

kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    implementation("com.google.mediapipe:tasks-vision:0.10.26")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.lifecycle:lifecycle-service:2.9.1")
    val camerax = "1.4.2"
    implementation("androidx.camera:camera-camera2:$camerax")
    implementation("androidx.camera:camera-lifecycle:$camerax")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test:core:1.6.1")
}
