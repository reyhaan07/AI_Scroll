package com.reyhaan07.aiscroll

import android.Manifest
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.Switch
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : ComponentActivity() {
    private lateinit var skeleton: SkeletonView
    private lateinit var control: Switch
    private lateinit var start: Button
    private lateinit var intro: TextView
    private var wantsControl = false

    private val permission = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        if (hasCamera()) HandService.start(this) else intro.setText(R.string.camera_denied)
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setContentView(R.layout.main)
        Hub.load(this)
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root)) { v, insets ->
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }
        skeleton = findViewById(R.id.skeleton)
        control = findViewById(R.id.control)
        start = findViewById(R.id.start)
        intro = findViewById(R.id.intro)

        start.setOnClickListener {
            if (Hub.hands != null) HandService.stop(this)
            else if (hasCamera()) HandService.start(this)
            else permission.launch(if (Build.VERSION.SDK_INT >= 33) arrayOf(Manifest.permission.CAMERA, Manifest.permission.POST_NOTIFICATIONS) else arrayOf(Manifest.permission.CAMERA))
        }
        if (!BuildConfig.CONTROLS_APPS) control.visibility = View.INVISIBLE
        control.setOnClickListener {
            if (control.isChecked && Hub.touch == null) askForTouch()
            Hub.control = control.isChecked && Hub.touch != null
            if (!Hub.control) Hub.touch?.hide()
            refresh()
        }
        findViewById<View>(R.id.how).setOnClickListener {
            AlertDialog.Builder(this).setTitle(R.string.how).setMessage(R.string.how_text).setPositiveButton(R.string.done, null).show()
        }
        findViewById<View>(R.id.settings).setOnClickListener { showSettings() }
    }

    override fun onResume() {
        super.onResume()
        Hub.practice = findViewById(R.id.practice)
        Hub.onFrame = { skeleton.show(it) }
        Hub.onStateChange = { refresh() }
        refresh()
    }

    override fun onPause() {
        Hub.onFrame = null
        Hub.onStateChange = null
        Hub.practice = null
        // Without control of other apps there is nothing to do in the background, so let go of the camera.
        if (!Hub.control && !isChangingConfigurations) HandService.stop(this)
        super.onPause()
    }

    private fun hasCamera() = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    private fun refresh() {
        if (wantsControl && Hub.touch != null) {
            wantsControl = false
            Hub.control = true
        }
        val on = Hub.hands != null
        start.setText(if (on) R.string.stop else R.string.start)
        intro.visibility = if (on) View.GONE else View.VISIBLE
        if (!on) skeleton.show(null)
        control.isChecked = Hub.control
    }

    private fun askForTouch() {
        AlertDialog.Builder(this)
            .setTitle(R.string.ask_title)
            .setMessage(R.string.ask_text)
            .setPositiveButton(R.string.open_settings) { _, _ ->
                wantsControl = true
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
            .setNegativeButton(R.string.cancel, null)
            .show()
    }

    private fun showSettings() {
        val pad = (20 * resources.displayMetrics.density).toInt()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad / 2, pad, 0)
        }
        fun slider(name: String, value: Double, set: (Double) -> Unit) {
            box.addView(TextView(this).apply { text = name })
            box.addView(SeekBar(this).apply {
                contentDescription = name
                max = 25
                progress = Math.round((value - 0.5) * 10).toInt()
                minimumHeight = pad * 2
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(s: SeekBar, p: Int, user: Boolean) = set(0.5 + p / 10.0)
                    override fun onStartTrackingTouch(s: SeekBar) = Unit
                    override fun onStopTrackingTouch(s: SeekBar) = Unit
                })
            })
        }
        val o = Hub.options
        slider("Sensitivity", o.sensitivity) { o.sensitivity = it }
        slider("Scroll speed", o.scrollSpeed) { o.scrollSpeed = it }
        slider("Zoom speed", o.zoomSpeed) { o.zoomSpeed = it }
        box.addView(CheckBox(this).apply {
            text = "Page follows the hand, like a touch"
            isChecked = o.natural
            setOnCheckedChangeListener { _, on -> o.natural = on }
        })
        AlertDialog.Builder(this).setTitle(R.string.settings).setView(box).setPositiveButton(R.string.done, null)
            .setOnDismissListener { Hub.save(this) }.show()
    }
}
