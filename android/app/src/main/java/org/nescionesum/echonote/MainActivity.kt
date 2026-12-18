package org.nescionesum.echonote

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import com.google.android.material.snackbar.Snackbar
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.io.PrintWriter
import java.io.StringWriter
import java.util.concurrent.Executors
import kotlin.math.atan2

private const val IDLE = "idle"

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var pendingPath: String? = null
    // Image decoding runs here so large photos do not block the UI thread.
    private val decoder = Executors.newSingleThreadExecutor()
    private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

    private val takePicture = registerForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        crumb("camera returned ok=$ok")
        val path = pendingPath
        pendingPath = null
        val file = path?.let { File(it) }
        if (ok && file != null && file.exists() && file.length() > 0) {
            runOcr(listOf(providerUri(file))) { file.delete() }
        } else {
            file?.delete()
            crumb(IDLE)
            js("EchoBridge.onCancel()")
        }
    }

    private val pickImages = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        crumb("gallery returned ${uris?.size ?: 0}")
        if (uris.isNullOrEmpty()) { crumb(IDLE); js("EchoBridge.onCancel()") } else runOcr(uris) {}
    }

    // ---- diagnostics: Java crashes are saved; a breadcrumb records the step in progress
    // so a native crash (which cannot be caught) still shows where it happened. ----
    private fun crumb(step: String) {
        try { File(filesDir, "breadcrumb.txt").writeText(step) } catch (_: Throwable) {}
    }

    private fun installCrashHandler() {
        val prev = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            try {
                val sw = StringWriter(); e.printStackTrace(PrintWriter(sw))
                File(filesDir, "crash.txt").writeText("Thread ${t.name}\n$sw")
            } catch (_: Throwable) {}
            prev?.uncaughtException(t, e)
        }
    }

    private fun collectLastCrash(restored: Boolean): String {
        val sb = StringBuilder()
        try {
            val c = File(filesDir, "crash.txt")
            if (c.exists()) { sb.append(c.readText()); c.delete() }
            val b = File(filesDir, "breadcrumb.txt")
            if (b.exists()) {
                val step = b.readText()
                if (!restored && step.isNotBlank() && step != IDLE) {
                    if (sb.isNotEmpty()) sb.append("\n")
                    sb.append("Last step before the app closed: ").append(step)
                }
            }
        } catch (_: Throwable) {}
        if (sb.isNotEmpty()) {
            sb.insert(0, "Echo Note ${packageManager.getPackageInfo(packageName, 0).versionName}, Android ${android.os.Build.VERSION.RELEASE}, ${android.os.Build.MODEL}\n")
        }
        if (!restored) crumb(IDLE)
        return sb.toString()
    }
    private var lastCrash: String = ""

    // Page readiness (keeps the splash screen up until the web UI has rendered) and system bar insets in CSS px.
    @Volatile private var pageReady = false
    private var insetTop = 0f
    private var insetBottom = 0f
    private fun sendInsets() {
        js("EchoBridge.setInsets($insetTop, $insetBottom)")
    }

    private fun providerUri(f: File): Uri = FileProvider.getUriForFile(this, "$packageName.files", f)

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val started = SystemClock.uptimeMillis()
        splash.setKeepOnScreenCondition { !pageReady && SystemClock.uptimeMillis() - started < 2000 }
        installCrashHandler()
        lastCrash = collectLastCrash(restored = savedInstanceState != null)
        pendingPath = savedInstanceState?.getString("pendingPath")
        clearOldPhotos()

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        web.setBackgroundColor(ContextCompat.getColor(this, R.color.bg))
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.allowFileAccess = false
        web.settings.allowContentAccess = false
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val u = request.url
                if (u.host == "appassets.androidplatform.net") return false
                startActivity(Intent(Intent.ACTION_VIEW, u))
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                sendInsets()
                pageReady = true
            }
        }
        // Edge-to-edge: the page draws under the status and navigation bars and pads itself using
        // these values. The keyboard (IME) is handled by padding the WebView so inputs stay visible.
        ViewCompat.setOnApplyWindowInsetsListener(web) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val d = resources.displayMetrics.density
            insetTop = bars.top / d
            insetBottom = if (ime.bottom > 0) 0f else bars.bottom / d
            v.setPadding(bars.left, 0, bars.right, ime.bottom)
            sendInsets()
            WindowInsetsCompat.CONSUMED
        }
        web.addJavascriptInterface(Bridge(), "Android")
        setContentView(web)
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else finish()
            }
        })
    }

    override fun onDestroy() {
        decoder.shutdown()
        super.onDestroy()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        pendingPath?.let { outState.putString("pendingPath", it) }
    }

    private fun photoDir(): File = File(cacheDir, "photos").apply { mkdirs() }

    private fun clearOldPhotos() {
        val keep = pendingPath
        photoDir().listFiles()?.forEach { if (it.absolutePath != keep) it.delete() }
    }

    private fun js(code: String) {
        runOnUiThread { web.evaluateJavascript("window.EchoBridge && $code", null) }
    }

    /** OCR each image in turn; send lines with boxes to the page. Photos are never kept. */
    private fun runOcr(uris: List<Uri>, done: () -> Unit) {
        if (uris.isEmpty()) { crumb(IDLE); done(); return }
        val uri = uris.first()
        crumb("decoding image")
        decoder.execute {
            val decoded = try {
                loadImage(uri)
            } catch (e: Throwable) {
                js("EchoBridge.onError(${JSONObject.quote("Image failed: " + (e.message ?: e.javaClass.simpleName))})")
                runOnUiThread { runOcr(uris.drop(1), done) }
                return@execute
            }
            runOnUiThread {
                crumb("running OCR (ML Kit)")
                recognizer.process(decoded.first)
                    .addOnSuccessListener { text ->
                        js("EchoBridge.onOcr(${toJson(text)})")
                    }
                    .addOnFailureListener { e ->
                        js("EchoBridge.onError(${JSONObject.quote(e.message ?: "OCR failed")})")
                    }
                    .addOnCompleteListener {
                        decoded.second.recycle()
                        crumb(IDLE)
                        runOcr(uris.drop(1), done)
                    }
            }
        }
    }

    /** Halve the photo (power-of-2 steps) only while the result stays >= 3000 px on the long side, then apply EXIF rotation. */
    private fun loadImage(uri: Uri): Pair<InputImage, Bitmap> {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        // decodeStream returns null when inJustDecodeBounds is set, so check the stream, not the result.
        val stream = contentResolver.openInputStream(uri) ?: throw IOException("cannot open image")
        stream.use { BitmapFactory.decodeStream(it, null, bounds) }
        val maxDim = maxOf(bounds.outWidth, bounds.outHeight)
        if (maxDim <= 0) throw IOException("not an image")
        var sample = 1
        while (maxDim / (sample * 2) >= 3000) sample *= 2
        val opts = BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = Bitmap.Config.ARGB_8888 }
        val bmp = contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
            ?: throw IOException("cannot decode image")
        val rotation = try {
            contentResolver.openInputStream(uri)?.use {
                when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270
                    else -> 0
                }
            } ?: 0
        } catch (_: Throwable) { 0 }
        return InputImage.fromBitmap(bmp, rotation) to bmp
    }

    private fun toJson(text: Text): String {
        val lines = JSONArray()
        for (block in text.textBlocks) {
            for (line in block.lines) {
                val b = line.boundingBox ?: continue
                val cp = line.cornerPoints
                val angle = if (cp != null && cp.size >= 2) {
                    Math.toDegrees(atan2((cp[1].y - cp[0].y).toDouble(), (cp[1].x - cp[0].x).toDouble()))
                } else 0.0
                lines.put(JSONObject().apply {
                    put("t", line.text)
                    put("x", b.left); put("y", b.top)
                    put("w", b.width()); put("h", b.height())
                    put("a", angle)
                })
            }
        }
        return JSONObject().put("lines", lines).toString()
    }

    inner class Bridge {
        @JavascriptInterface
        fun ready() { pageReady = true }

        @JavascriptInterface
        fun haptic() {
            runOnUiThread {
                val c = if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.KEYBOARD_TAP
                web.performHapticFeedback(c)
            }
        }

        /** Material snackbar above the page's bottom bar; the optional Undo calls back into the page. */
        @JavascriptInterface
        fun snack(msg: String, undo: Boolean) {
            runOnUiThread {
                val sb = Snackbar.make(web, msg, if (undo) 6000 else Snackbar.LENGTH_SHORT)
                if (undo) sb.setAction("Undo") { js("EchoBridge.onUndo()") }
                sb.view.translationY = -(72 * resources.displayMetrics.density)
                sb.show()
            }
        }

        @JavascriptInterface
        fun capture() {
            runOnUiThread {
                var f: File? = null
                try {
                    crumb("opening camera app")
                    f = File.createTempFile("echo_", ".jpg", photoDir())
                    pendingPath = f.absolutePath
                    takePicture.launch(providerUri(f))
                } catch (e: Throwable) {
                    f?.delete(); pendingPath = null; crumb(IDLE)
                    js("EchoBridge.onError(${JSONObject.quote("Camera failed: " + (e.message ?: e.javaClass.simpleName))})")
                }
            }
        }

        @JavascriptInterface
        fun pick() {
            runOnUiThread {
                try { crumb("opening gallery"); pickImages.launch("image/*") }
                catch (e: Throwable) { crumb(IDLE); js("EchoBridge.onError(${JSONObject.quote("Gallery failed: " + (e.message ?: e.javaClass.simpleName))})") }
            }
        }

        @JavascriptInterface
        fun lastCrash(): String { val s = lastCrash; lastCrash = ""; return s }

        @JavascriptInterface
        fun copy(text: String) {
            runOnUiThread {
                val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("Echo note", text))
            }
        }
    }
}
