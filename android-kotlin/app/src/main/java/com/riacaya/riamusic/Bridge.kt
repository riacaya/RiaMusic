package com.riacaya.riamusic

import android.content.ContentUris
import android.content.ContentValues
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStream
import java.lang.ref.WeakReference

object Bridge {
    private var activityRef: WeakReference<MainActivity>? = null
    private var webViewRef: WeakReference<WebView>? = null
    var pendingPermissionKind: String? = null
    var pendingPickResultJson: String = "null"

    fun attach(activity: MainActivity, webView: WebView) {
        activityRef = WeakReference(activity)
        webViewRef = WeakReference(webView)
    }

    private fun activity(): MainActivity? = activityRef?.get()
    private fun webView(): WebView? = webViewRef?.get()

    fun notifyPermissionResult(kind: String, granted: Boolean) {
        pendingPermissionKind = null
        val detail = JSONObject().put("kind", kind).put("granted", granted).toString()
        val js = "window.dispatchEvent(new CustomEvent('ria-permission-result',{detail:$detail}));"
        webView()?.post { webView()?.evaluateJavascript(js, null) }
    }

    @JavascriptInterface
    fun platform(): String = "android"

    @JavascriptInterface
    fun appVersion(): String {
        val a = activity() ?: return "1.0.0"
        return try {
            val p = a.packageManager.getPackageInfo(a.packageName, 0)
            if (Build.VERSION.SDK_INT >= 28) p.longVersionCode.toString() else p.versionCode.toString()
        } catch (_: Exception) { "1.0.0" }
    }

    @JavascriptInterface
    fun capabilities(): String {
        return JSONObject()
            .put("native", true)
            .put("platform", "android")
            .put("scanMedia", true)
            .put("pickAudio", true)
            .put("pickVideo", true)
            .put("pickFolder", true)
            .put("persistUri", true)
            .put("userData", true)
            .toString()
    }

    @JavascriptInterface
    fun getMediaPermissionStatus(kind: String): String {
        val a = activity() ?: return JSONObject().put("granted", false).put("mode", "unavailable").toString()
        val granted = a.hasMediaPermission(kind)
        return JSONObject().put("granted", granted).put("kind", kind).put("mode", "runtime").toString()
    }

    @JavascriptInterface
    fun requestMediaPermission(kind: String): String {
        val a = activity() ?: return JSONObject().put("granted", false).put("kind", kind).toString()
        val granted = a.hasMediaPermission(kind)
        if (!granted) a.runOnUiThread { a.requestMediaPermission(kind) }
        return JSONObject().put("granted", granted).put("kind", kind).put("requested", !granted).toString()
    }

    @JavascriptInterface
    fun scanMedia(kind: String): String {
        val a = activity() ?: return JSONObject().put("supported", false).put("items", JSONArray()).toString()
        if (!a.hasMediaPermission(kind)) {
            return JSONObject().put("supported", true).put("granted", false).put("items", JSONArray()).toString()
        }
        val items = JSONArray()
        try {
            val collection = if (kind == "video") {
                if (Build.VERSION.SDK_INT >= 29) MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
                else MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            } else {
                if (Build.VERSION.SDK_INT >= 29) MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
                else MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            }
            val projection = mutableListOf(
                MediaStore.MediaColumns._ID,
                MediaStore.MediaColumns.DISPLAY_NAME,
                MediaStore.MediaColumns.TITLE,
                MediaStore.MediaColumns.MIME_TYPE,
                MediaStore.MediaColumns.SIZE,
                MediaStore.MediaColumns.DATE_ADDED
            )
            if (Build.VERSION.SDK_INT >= 29) projection.add(MediaStore.MediaColumns.RELATIVE_PATH)
            val sort = "${MediaStore.MediaColumns.DATE_ADDED} DESC"
            a.contentResolver.query(collection, projection.toTypedArray(), null, null, sort)?.use { c ->
                val idCol = c.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)
                val nameCol = c.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
                val titleCol = c.getColumnIndex(MediaStore.MediaColumns.TITLE)
                val mimeCol = c.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
                val sizeCol = c.getColumnIndex(MediaStore.MediaColumns.SIZE)
                val dateCol = c.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED)
                val relCol = c.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH)
                while (c.moveToNext()) {
                    val id = c.getLong(idCol)
                    val contentUri = ContentUris.withAppendedId(collection, id)
                    val name = if (nameCol >= 0) c.getString(nameCol) else null
                    val title = if (titleCol >= 0) c.getString(titleCol) else null
                    val mime = if (mimeCol >= 0) c.getString(mimeCol) else null
                    val size = if (sizeCol >= 0) c.getLong(sizeCol) else 0L
                    val date = if (dateCol >= 0) c.getLong(dateCol) else 0L
                    val rel = if (relCol >= 0) c.getString(relCol) else null
                    items.put(JSONObject()
                        .put("id", "mediastore:$kind:$id")
                        .put("uri", contentUri.toString())
                        .put("name", name ?: title ?: "Media $id")
                        .put("title", title ?: name ?: "Media $id")
                        .put("type", mime ?: if (kind == "video") "video/*" else "audio/*")
                        .put("size", size)
                        .put("dateAdded", date)
                        .put("relativePath", rel ?: "")
                        .put("path", ((rel ?: "") + (name ?: "")))
                    )
                }
            }
        } catch (_: Exception) { }
        return JSONObject().put("supported", true).put("granted", true).put("items", items).toString()
    }

    @JavascriptInterface
    fun pickAudio(): String {
        activity()?.runOnUiThread { activity()?.launchPicker("audio/*", true) }
        return JSONObject().put("pending", true).put("kind", "audio").toString()
    }

    @JavascriptInterface
    fun pickVideo(): String {
        activity()?.runOnUiThread { activity()?.launchPicker("video/*", true) }
        return JSONObject().put("pending", true).put("kind", "video").toString()
    }

    @JavascriptInterface
    fun pickFolder(kind: String): String {
        activity()?.runOnUiThread {
            val mime = if (kind == "video") "video/*" else "audio/*"
            activity()?.launchPicker(mime, true)
        }
        return JSONObject().put("pending", true).put("kind", kind).toString()
    }

    @JavascriptInterface
    fun takePendingPickResult(): String {
        val v = pendingPickResultJson
        pendingPickResultJson = "null"
        return v
    }

    @JavascriptInterface
    fun resolvePlayableUri(uri: String): String {
        if (uri.isBlank()) return uri
        return if (uri.startsWith("content://")) {
            "https://appassets.androidplatform.net/__content/?u=" + Uri.encode(uri)
        } else uri
    }

    @JavascriptInterface
    fun saveRecording(name: String, dataUrl: String): String {
        val a = activity() ?: return JSONObject().put("ok", false).toString()
        return try {
            val data = dataUrl.substringAfter(",", dataUrl)
            val bytes = Base64.decode(data, Base64.DEFAULT)
            val mime = "audio/webm"
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, mime)
                if (Build.VERSION.SDK_INT >= 29) {
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/RiaMusic")
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
            }
            val collection = if (Build.VERSION.SDK_INT >= 29)
                MediaStore.Downloads.EXTERNAL_CONTENT_URI else MediaStore.Files.getContentUri("external")
            val uri = a.contentResolver.insert(collection, values)
            if (uri != null) {
                a.contentResolver.openOutputStream(uri)?.use { out: OutputStream -> out.write(bytes) }
                if (Build.VERSION.SDK_INT >= 29) {
                    values.clear(); values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    a.contentResolver.update(uri, values, null, null)
                }
                JSONObject().put("ok", true).put("uri", uri.toString()).put("path", "Download/RiaMusic/$name").toString()
            } else JSONObject().put("ok", false).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "error").toString()
        }
    }

    fun buildPickedJson(a: MainActivity, uris: List<Uri>): String {
        val arr = JSONArray()
        for (uri in uris) {
            val obj = JSONObject().put("uri", uri.toString())
            try {
                a.contentResolver.query(uri, null, null, null, null)?.use { c ->
                    if (c.moveToFirst()) {
                        val nameIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        val sizeIdx = c.getColumnIndex(OpenableColumns.SIZE)
                        if (nameIdx >= 0) obj.put("name", c.getString(nameIdx))
                        if (sizeIdx >= 0) obj.put("size", c.getLong(sizeIdx))
                    }
                }
            } catch (_: Exception) { }
            try { obj.put("type", a.contentResolver.getType(uri)) } catch (_: Exception) { }
            arr.put(obj)
        }
        return JSONObject().put("files", arr).put("items", arr).toString()
    }

    private fun safeUserDataFile(path: String): java.io.File? {
        val a = activity() ?: return null
        val base = java.io.File(a.filesDir, "data")
        val rel = path.replace("\\", "/").trimStart('/')
        val target = java.io.File(base, rel)
        val basePath = base.canonicalPath + java.io.File.separator
        val targetPath = target.canonicalPath
        return if (targetPath == base.canonicalPath || targetPath.startsWith(basePath)) target else null
    }

    @JavascriptInterface
    fun userDataRead(path: String): String {
        return try {
            val f = safeUserDataFile(path ?: "") ?: return JSONObject().put("ok", false).put("error", "invalid path").toString()
            if (!f.exists() || !f.isFile) return JSONObject().put("ok", false).put("error", "not found").toString()
            val content = f.readText(Charsets.UTF_8)
            JSONObject().put("ok", true).put("path", path).put("content", content).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "error").toString()
        }
    }

    @JavascriptInterface
    fun userDataWrite(path: String, content: String): String {
        return try {
            val f = safeUserDataFile(path ?: "") ?: return JSONObject().put("ok", false).put("error", "invalid path").toString()
            f.parentFile?.mkdirs()
            f.writeText(content ?: "", Charsets.UTF_8)
            JSONObject().put("ok", true).put("path", path).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "error").toString()
        }
    }

    @JavascriptInterface
    fun userDataList(path: String): String {
        return try {
            val rel = (path ?: "").replace("\\", "/").trim('/')
            val f = if (rel.isEmpty()) java.io.File(activity()?.filesDir, "data") else safeUserDataFile(rel)
            if (f == null) return JSONObject().put("ok", false).put("error", "invalid path").put("files", JSONArray()).put("dirs", JSONArray()).toString()
            if (!f.exists() || !f.isDirectory) return JSONObject().put("ok", true).put("files", JSONArray()).put("dirs", JSONArray()).toString()
            val files = JSONArray()
            val dirs = JSONArray()
            f.listFiles()?.forEach { child ->
                if (child.isDirectory) dirs.put(child.name) else files.put(child.name)
            }
            JSONObject().put("ok", true).put("files", files).put("dirs", dirs).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "error").put("files", JSONArray()).put("dirs", JSONArray()).toString()
        }
    }

    @JavascriptInterface
    fun userDataDelete(path: String): String {
        return try {
            val f = safeUserDataFile(path ?: "") ?: return JSONObject().put("ok", false).put("error", "invalid path").toString()
            if (f.exists()) {
                if (f.isDirectory) f.deleteRecursively() else f.delete()
            }
            JSONObject().put("ok", true).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "error").toString()
        }
    }
}
