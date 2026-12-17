package com.scherffhq.mobile

import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.util.concurrent.Executors

class FileActionsModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName(): String = "FileActions"

  @ReactMethod
  fun open(path: String, mime: String, name: String, promise: Promise) {
    val file = cached(path) ?: return promise.reject("invalid_path", "not a downloaded file")
    try {
      val intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(uriOf(file), typeOf(mime, name))
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("open_failed", error.message ?: "no app can open this file", error)
    }
  }

  @ReactMethod
  fun share(path: String, mime: String, name: String, promise: Promise) {
    val file = cached(path) ?: return promise.reject("invalid_path", "not a downloaded file")
    try {
      val uri = uriOf(file)
      val send = Intent(Intent.ACTION_SEND)
        .setType(typeOf(mime, name))
        .putExtra(Intent.EXTRA_STREAM, uri)
        .putExtra(Intent.EXTRA_TITLE, name)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      send.clipData = ClipData.newRawUri(name, uri)
      val chooser = Intent.createChooser(send, name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(chooser)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("share_failed", error.message ?: "the file could not be shared", error)
    }
  }

  @ReactMethod
  fun saveToDownloads(path: String, mime: String, name: String, promise: Promise) {
    val file = cached(path) ?: return promise.reject("invalid_path", "not a downloaded file")
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      promise.reject("unsupported", "saving to Downloads needs Android 10")
      return
    }
    executor.execute {
      var target: Uri? = null
      try {
        val values = ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, name)
          put(MediaStore.Downloads.MIME_TYPE, typeOf(mime, name))
          put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
          put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val resolver = context.contentResolver
        target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: throw IllegalStateException("Downloads is not available")
        resolver.openOutputStream(target)?.use { output -> file.inputStream().use { it.copyTo(output) } } ?: throw IllegalStateException("Downloads is not writable")
        val done = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
        resolver.update(target, done, null, null)
        promise.resolve(null)
      } catch (error: Exception) {
        target?.let { runCatching { context.contentResolver.delete(it, null, null) } }
        promise.reject("save_failed", error.message ?: "the file could not be saved", error)
      }
    }
  }

  private fun cached(path: String): File? {
    val file = File(path)
    val allowed = File(context.cacheDir, FOLDER).canonicalPath + File.separator
    return if (file.isFile && file.canonicalPath.startsWith(allowed)) file else null
  }

  private fun uriOf(file: File): Uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)

  private fun typeOf(mime: String, name: String): String {
    if (mime.isNotEmpty() && mime != "application/octet-stream") return mime
    val extension = MimeTypeMap.getFileExtensionFromUrl(Uri.encode(name)).lowercase()
    return MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension) ?: "application/octet-stream"
  }

  companion object {
    const val FOLDER = "files"
    private val executor = Executors.newSingleThreadExecutor()
  }
}
