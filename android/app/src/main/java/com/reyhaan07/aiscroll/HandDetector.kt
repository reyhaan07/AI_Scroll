package com.reyhaan07.aiscroll

import android.content.Context
import android.graphics.Bitmap
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker.HandLandmarkerOptions

/** Finds up to two hands in a picture. Use from one thread. */
class HandDetector(context: Context) : AutoCloseable {
    private val model = HandLandmarker.createFromOptions(
        context,
        HandLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("hand_landmarker.task").build())
            .setRunningMode(RunningMode.VIDEO)
            .setNumHands(2)
            .setMinHandDetectionConfidence(0.35f)
            .setMinHandPresenceConfidence(0.5f)
            .setMinTrackingConfidence(0.4f)
            .build(),
    )

    fun detect(image: Bitmap, timeMs: Long): List<HandInput> {
        val r = model.detectForVideo(BitmapImageBuilder(image).build(), timeMs)
        return r.landmarks().mapIndexed { i, hand ->
            val world = r.worldLandmarks()[i]
            HandInput(
                DoubleArray(63) { k -> hand[k / 3].let { if (k % 3 == 0) it.x() else if (k % 3 == 1) it.y() else it.z() }.toDouble() },
                DoubleArray(63) { k -> world[k / 3].let { if (k % 3 == 0) it.x() else if (k % 3 == 1) it.y() else it.z() }.toDouble() },
            )
        }
    }

    override fun close() = model.close()
}
