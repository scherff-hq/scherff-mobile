package com.scherffhq.mobile

import android.app.Activity
import android.content.ClipData
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import java.io.File
import java.util.concurrent.Executors

class GalleryModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private var picking: Promise? = null
  private var capturing: Pair<Promise, File>? = null

  private val results = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      when (requestCode) {
        PICK_REQUEST -> picked(if (resultCode == Activity.RESULT_OK) data else null)
        CAPTURE_REQUEST -> captured(resultCode == Activity.RESULT_OK)
      }
    }
  }

  init {
    context.addActivityEventListener(results)
  }

  override fun getName(): String = "Gallery"

  override fun invalidate() {
    context.removeActivityEventListener(results)
    super.invalidate()
  }

  @ReactMethod
  fun recent(offset: Int, limit: Int, promise: Promise) {
    executor.execute {
      try {
        val items = Arguments.createArray()
        query(offset, limit)?.use { cursor ->
          val applied = cursor.extras?.getStringArray(ContentResolver.EXTRA_HONORED_ARGS)?.contains(ContentResolver.QUERY_ARG_OFFSET) == true
          cursor.moveToPosition(if (applied) -1 else offset - 1)
          while (items.size() < limit && cursor.moveToNext()) items.pushMap(itemOf(cursor))
        }
        promise.resolve(items)
      } catch (error: Exception) {
        promise.reject("query_failed", error.message ?: "the gallery could not be read", error)
      }
    }
  }

  @ReactMethod
  fun pick(promise: Promise) {
    val activity = context.currentActivity ?: return promise.reject("no_activity", "the app is not in front")
    val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      Intent(MediaStore.ACTION_PICK_IMAGES).putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, PICK_MAX)
    } else {
      Intent(Intent.ACTION_GET_CONTENT)
        .addCategory(Intent.CATEGORY_OPENABLE)
        .setType("*/*")
        .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "video/*"))
        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
    }
    picking?.resolve(Arguments.createArray())
    picking = promise
    try {
      activity.startActivityForResult(intent, PICK_REQUEST)
    } catch (error: Exception) {
      picking = null
      promise.reject("pick_failed", error.message ?: "the gallery could not be opened", error)
    }
  }

  @ReactMethod
  fun capture(promise: Promise) {
    val activity = context.currentActivity ?: return promise.reject("no_activity", "the app is not in front")
    try {
      val folder = File(context.cacheDir, FOLDER)
      folder.mkdirs()
      val oldest = System.currentTimeMillis() - KEEP_MS
      folder.listFiles()?.filter { it.lastModified() < oldest }?.forEach { it.delete() }
      val file = File(folder, "photo-${System.currentTimeMillis()}.jpg")
      val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
      val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
        .putExtra(MediaStore.EXTRA_OUTPUT, uri)
        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
      intent.clipData = ClipData.newRawUri(file.name, uri)
      capturing?.first?.resolve(null)
      capturing = Pair(promise, file)
      activity.startActivityForResult(intent, CAPTURE_REQUEST)
    } catch (error: Exception) {
      capturing = null
      promise.reject("capture_failed", error.message ?: "the camera could not be opened", error)
    }
  }

  private fun picked(data: Intent?) {
    val promise = picking ?: return
    picking = null
    val clip = data?.clipData
    val uris = if (clip != null) (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri } else listOfNotNull(data?.data)
    executor.execute {
      try {
        val files = Arguments.createArray()
        for (uri in uris) files.pushMap(fileOf(uri))
        promise.resolve(files)
      } catch (error: Exception) {
        promise.reject("pick_failed", error.message ?: "the files could not be read", error)
      }
    }
  }

  private fun captured(done: Boolean) {
    val (promise, file) = capturing ?: return
    capturing = null
    if (!done || file.length() == 0L) {
      file.delete()
      promise.resolve(null)
      return
    }
    promise.resolve(described(Uri.fromFile(file), file.name, "image/jpeg", file.length()))
  }

  private fun query(offset: Int, limit: Int): Cursor? {
    val selection = "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (?, ?)"
    val wanted = arrayOf(MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE.toString(), MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO.toString())
    val order = arrayOf(MediaStore.Files.FileColumns.DATE_ADDED, MediaStore.Files.FileColumns._ID)
    val options = Bundle().apply {
      putString(ContentResolver.QUERY_ARG_SQL_SELECTION, selection)
      putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, wanted)
      putStringArray(ContentResolver.QUERY_ARG_SORT_COLUMNS, order)
      putInt(ContentResolver.QUERY_ARG_SORT_DIRECTION, ContentResolver.QUERY_SORT_DIRECTION_DESCENDING)
      putInt(ContentResolver.QUERY_ARG_LIMIT, limit)
      putInt(ContentResolver.QUERY_ARG_OFFSET, offset)
    }
    return context.contentResolver.query(COLLECTION, COLUMNS, options, null)
  }

  private fun itemOf(cursor: Cursor): WritableMap {
    val id = cursor.getLong(0)
    val video = cursor.getInt(4) == MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO
    val collection = if (video) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
    val type = cursor.getString(2) ?: if (video) "video/mp4" else "image/jpeg"
    val item = described(ContentUris.withAppendedId(collection, id), cursor.getString(1) ?: "file", type, cursor.getLong(3))
    item.putString("id", id.toString())
    if (video) item.putDouble("durationMs", cursor.getLong(5).toDouble())
    return item
  }

  private fun fileOf(uri: Uri): WritableMap {
    val type = context.contentResolver.getType(uri) ?: "application/octet-stream"
    var name = "file"
    var size = 0L
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
      if (cursor.moveToFirst()) {
        name = cursor.getString(0) ?: name
        size = cursor.getLong(1)
      }
    }
    return described(uri, name, type, size)
  }

  private fun described(uri: Uri, name: String, type: String, size: Long): WritableMap {
    val file = Arguments.createMap()
    file.putString("uri", uri.toString())
    file.putString("name", name)
    file.putString("type", type)
    file.putDouble("size", size.toDouble())
    return file
  }

  private companion object {
    const val PICK_REQUEST = 7301
    const val CAPTURE_REQUEST = 7302
    const val PICK_MAX = 30
    const val FOLDER = "captures"
    const val KEEP_MS = 24 * 60 * 60 * 1000L
    val COLLECTION: Uri = MediaStore.Files.getContentUri("external")
    val COLUMNS = arrayOf(
      MediaStore.Files.FileColumns._ID,
      MediaStore.Files.FileColumns.DISPLAY_NAME,
      MediaStore.Files.FileColumns.MIME_TYPE,
      MediaStore.Files.FileColumns.SIZE,
      MediaStore.Files.FileColumns.MEDIA_TYPE,
      MediaStore.Video.VideoColumns.DURATION,
    )
    val executor = Executors.newSingleThreadExecutor()
  }
}
