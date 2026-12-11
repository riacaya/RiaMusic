package com.riacaya.riamusic

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.GeolocationPermissions
import android.webkit.MimeTypeMap
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.view.ViewGroup
import android.content.pm.ActivityInfo
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.ByteArrayInputStream
import java.io.InputStream

class MainActivity : ComponentActivity() {

    companion object {
        const val APP_URL = "https://appassets.androidplatform.net/app/index.html"
        private const val REQ_MEDIA = 2001
        private const val REQ_LOCATION = 2002
    }

    lateinit var webView: WebView
        private set

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null
    private var geoOrigin: String? = null
    private var geoCallback: GeolocationPermissions.Callback? = null

    private val pickDocuments = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result: ActivityResult ->
        val uris = mutableListOf<Uri>()
        if (result.resultCode == Activity.RESULT_OK) {
            val data = result.data
            val clip = data?.clipData
            if (clip != null) {
                for (i in 0 until clip.itemCount) {
                    clip.getItemAt(i)?.uri?.let { uri ->
                        tryPersistRead(uri)
                        uris.add(uri)
                    }
                }
            } else {
                data?.data?.let { uri ->
                    tryPersistRead(uri)
                    uris.add(uri)
                }
            }
        }
        filePathCallback?.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
        filePathCallback = null
        if (uris.isNotEmpty()) {
            Bridge.pendingPickResultJson = Bridge.buildPickedJson(this, uris)
            dispatchToWeb("ria-pick-result", Bridge.pendingPickResultJson)
        } else {
            dispatchToWeb("ria-pick-result", """{"files":[],"items":[]}""")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = Color.rgb(11, 17, 16)
        window.navigationBarColor = Color.rgb(11, 17, 16)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webview)
        Bridge.attach(this, webView)
        applyInsetsToWebParent()
        configureWebView()
        webView.loadUrl(APP_URL)
    }

    private fun applyInsetsToWebParent() {
        val webParent = webView.parent as? View ?: webView
        ViewCompat.setOnApplyWindowInsetsListener(webParent) { view, insets ->
            val bars: Insets = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(webParent)
    }

    private fun configureWebView() {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            databaseEnabled = true
            loadsImagesAutomatically = true
        }
        webView.addJavascriptInterface(Bridge, "RiaBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url ?: return null
                if (url.scheme == "https" && url.host == "appassets.androidplatform.net") {
                    val path = url.path ?: ""
                    if (path.startsWith("/__content/")) {
                        return serveContentProxy(url, request)
                    }
                    if (path.startsWith("/app/")) {
                        return serveAppAsset(path.removePrefix("/app/"))
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                if (customView != null) { callback?.onCustomViewHidden(); return }
                customView = view
                customViewCallback = callback
                (window.decorView as FrameLayout).addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
                webView.visibility = View.GONE
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY)
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            }

            override fun onHideCustomView() {
                val view = customView ?: return
                (window.decorView as FrameLayout).removeView(view)
                customView = null
                webView.visibility = View.VISIBLE
                @Suppress("DEPRECATION")
                window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
                requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                customViewCallback?.onCustomViewHidden()
                customViewCallback = null
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val wants = request.resources.filter {
                        it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
                    }
                    if (wants.isNotEmpty()) request.grant(wants.toTypedArray()) else request.deny()
                }
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback?) {
                geoOrigin = origin
                geoCallback = callback
                if (hasLocationPermission()) {
                    callback?.invoke(origin, true, false)
                } else {
                    ActivityCompat.requestPermissions(
                        this@MainActivity,
                        arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                        REQ_LOCATION
                    )
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                val accept = fileChooserParams?.acceptTypes?.firstOrNull { !it.isNullOrBlank() } ?: "*/*"
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (accept.contains(",")) "*/*" else accept
                    if (fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                }
                pickDocuments.launch(intent)
                return true
            }
        }
    }

    private fun serveAppAsset(path: String): WebResourceResponse? {
        val clean = path.trimStart('/').ifBlank { "index.html" }
        val candidates = listOf("app/$clean", clean)
        for (assetPath in candidates) {
            try {
                val bytes = assets.open(assetPath).use { it.readBytes() }
                val mime = guessMime(assetPath)
                val headers = mutableMapOf("Cache-Control" to "no-cache")
                return WebResourceResponse(mime, "utf-8", 200, "OK", headers, ByteArrayInputStream(bytes))
            } catch (_: Exception) { }
        }
        return WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream("Not found".toByteArray()))
    }

    private fun serveContentProxy(url: Uri, request: WebResourceRequest): WebResourceResponse? {
        val target = url.getQueryParameter("u") ?: return httpError(400, "Bad Request")
        return try {
            val uri = Uri.parse(target)
            val mime = contentResolver.getType(uri) ?: guessMimeFromUri(uri.toString()) ?: "application/octet-stream"
            val length = contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: -1L
            val rangeHeader = request.requestHeaders?.entries?.firstOrNull { it.key.equals("Range", true) }?.value
            if (rangeHeader != null && length > 0) {
                val range = Regex("bytes=(\\d*)-(\\d*)").find(rangeHeader)
                val start = range?.groupValues?.getOrNull(1)?.takeIf { it.isNotBlank() }?.toLongOrNull() ?: 0L
                val endReq = range?.groupValues?.getOrNull(2)?.takeIf { it.isNotBlank() }?.toLongOrNull() ?: (length - 1)
                val end = minOf(endReq, length - 1)
                if (start > end || start >= length) {
                    return WebResourceResponse(mime, null, 416, "Range Not Satisfiable", mapOf("Content-Range" to "bytes */$length"), ByteArrayInputStream(ByteArray(0)))
                }
                val chunkLen = (end - start + 1)
                val input = contentResolver.openInputStream(uri) ?: return httpError(404, "Not Found")
                if (start > 0) input.skip(start)
                val headers = mapOf(
                    "Content-Type" to mime,
                    "Accept-Ranges" to "bytes",
                    "Content-Length" to chunkLen.toString(),
                    "Content-Range" to "bytes $start-$end/$length"
                )
                WebResourceResponse(mime, null, 206, "Partial Content", headers, BoundedInputStream(input, chunkLen))
            } else {
                val input = contentResolver.openInputStream(uri) ?: return httpError(404, "Not Found")
                val headers = mutableMapOf<String, String>("Accept-Ranges" to "bytes")
                if (length >= 0) headers["Content-Length"] = length.toString()
                WebResourceResponse(mime, null, 200, "OK", headers, input)
            }
        } catch (_: Exception) {
            httpError(403, "Forbidden")
        }
    }

    private fun httpError(code: Int, msg: String): WebResourceResponse =
        WebResourceResponse("text/plain", "utf-8", code, msg, emptyMap(), ByteArrayInputStream(msg.toByteArray()))

    fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    }

    fun requiredMediaPermissions(kind: String): Array<String> {
        return if (Build.VERSION.SDK_INT >= 33) {
            if (kind == "video") arrayOf(Manifest.permission.READ_MEDIA_VIDEO) else arrayOf(Manifest.permission.READ_MEDIA_AUDIO)
        } else {
            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
    }

    fun hasMediaPermission(kind: String): Boolean {
        return requiredMediaPermissions(kind).all {
            ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
        }
    }

    fun requestMediaPermission(kind: String) {
        val perms = requiredMediaPermissions(kind)
        if (perms.all { ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED }) {
            Bridge.notifyPermissionResult(kind, true)
        } else {
            Bridge.pendingPermissionKind = kind
            ActivityCompat.requestPermissions(this, perms, REQ_MEDIA)
        }
    }

    fun launchPicker(mime: String, multiple: Boolean = true) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = mime
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
        }
        pickDocuments.launch(intent)
    }

    fun tryPersistRead(uri: Uri) {
        try {
            contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: Exception) { }
    }

    fun dispatchToWeb(event: String, detailJson: String) {
        val js = "window.dispatchEvent(new CustomEvent('$event',{detail:$detailJson}));"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        when (requestCode) {
            REQ_MEDIA -> {
                val granted = grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }
                Bridge.notifyPermissionResult(Bridge.pendingPermissionKind ?: "audio", granted)
            }
            REQ_LOCATION -> {
                val granted = grantResults.isNotEmpty() && grantResults.any { it == PackageManager.PERMISSION_GRANTED }
                geoCallback?.invoke(geoOrigin, granted, false)
                geoOrigin = null
                geoCallback = null
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (this::webView.isInitialized && webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    private fun guessMime(path: String): String = when {
        path.endsWith(".html") -> "text/html"
        path.endsWith(".js") || path.endsWith(".mjs") -> "application/javascript"
        path.endsWith(".css") -> "text/css"
        path.endsWith(".json") -> "application/json"
        path.endsWith(".svg") -> "image/svg+xml"
        path.endsWith(".png") -> "image/png"
        path.endsWith(".jpg") || path.endsWith(".jpeg") -> "image/jpeg"
        path.endsWith(".webp") -> "image/webp"
        path.endsWith(".mp3") -> "audio/mpeg"
        path.endsWith(".m4a") -> "audio/mp4"
        path.endsWith(".wav") -> "audio/wav"
        path.endsWith(".ogg") || path.endsWith(".oga") -> "audio/ogg"
        path.endsWith(".flac") -> "audio/flac"
        path.endsWith(".mp4") -> "video/mp4"
        path.endsWith(".webm") -> "video/webm"
        path.endsWith(".webmanifest") -> "application/manifest+json"
        else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(
            MimeTypeMap.getFileExtensionFromUrl(path)
        ) ?: "application/octet-stream"
    }

    private fun guessMimeFromUri(uri: String): String? {
        val ext = MimeTypeMap.getFileExtensionFromUrl(uri)
        return if (!ext.isNullOrBlank()) MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) else null
    }

    private class BoundedInputStream(private val input: InputStream, private var remaining: Long) : InputStream() {
        override fun read(): Int {
            if (remaining <= 0) return -1
            val r = input.read()
            if (r >= 0) remaining--
            return r
        }
        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (remaining <= 0) return -1
            val toRead = minOf(len.toLong(), remaining).toInt()
            val r = input.read(b, off, toRead)
            if (r > 0) remaining -= r
            return r
        }
        override fun close() { input.close() }
    }
}
