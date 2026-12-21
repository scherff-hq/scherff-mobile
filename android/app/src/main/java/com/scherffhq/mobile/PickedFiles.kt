package com.scherffhq.mobile

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap

internal fun fileOf(context: Context, uri: Uri): WritableMap {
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

internal fun described(uri: Uri, name: String, type: String, size: Long): WritableMap {
  val file = Arguments.createMap()
  file.putString("uri", uri.toString())
  file.putString("name", name)
  file.putString("type", type)
  file.putDouble("size", size.toDouble())
  return file
}
