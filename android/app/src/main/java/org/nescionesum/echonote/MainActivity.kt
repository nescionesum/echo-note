package org.nescionesum.echonote

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.math.atan2

class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var pendingPath: String? = null
    private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

    private val takePicture = registerForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val path = pendingPath
        pendingPath = null
        val file = path?.let { File(it) }
        if (ok && file != null && file.exists()) {
            runOcr(listOf(Uri.fromFile(file))) { file.delete() }
        } else {
            file?.delete()
            js("EchoBridge.onCancel()")
        }
    }

    private val pickImages = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        if (uris.isNullOrEmpty()) js("EchoBridge.onCancel()") else runOcr(uris) {}
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pendingPath = savedInstanceState?.getString("pendingPath")
        clearOldPhotos()

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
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
        if (uris.isEmpty()) { done(); return }
        val uri = uris.first()
        val image = try {
            InputImage.fromFilePath(this, uri)
        } catch (e: Exception) {
            js("EchoBridge.onError(${JSONObject.quote(e.message ?: "cannot open image")})")
            runOcr(uris.drop(1), done)
            return
        }
        recognizer.process(image)
            .addOnSuccessListener { text ->
                js("EchoBridge.onOcr(${toJson(text)})")
            }
            .addOnFailureListener { e ->
                js("EchoBridge.onError(${JSONObject.quote(e.message ?: "OCR failed")})")
            }
            .addOnCompleteListener {
                runOcr(uris.drop(1), done)
            }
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
        fun capture() {
            runOnUiThread {
                val f = File.createTempFile("ws", ".jpg", photoDir())
                pendingPath = f.absolutePath
                val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.files", f)
                try {
                    takePicture.launch(uri)
                } catch (e: Exception) {
                    f.delete(); pendingPath = null
                    js("EchoBridge.onError(${JSONObject.quote("No camera app available")})")
                }
            }
        }

        @JavascriptInterface
        fun pick() {
            runOnUiThread { pickImages.launch("image/*") }
        }

        @JavascriptInterface
        fun copy(text: String) {
            runOnUiThread {
                val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("Echo note", text))
            }
        }
    }
}
