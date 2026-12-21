package com.scherffhq.mobile

import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import androidx.core.content.IntentCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.Executors

class IncomingShareModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName(): String = "IncomingShare"

  @ReactMethod
  fun take(promise: Promise) {
    val activity = context.currentActivity ?: return promise.resolve(null)
    val intent = activity.intent
    if (intent == null || !isShare(intent)) return promise.resolve(null)
    activity.intent = Intent(Intent.ACTION_MAIN)
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return promise.resolve(null)
    executor.execute {
      try {
        val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString().orEmpty()
        val uris = streamsOf(intent)
        val readable = uris.filter(::isForeign)
        if (readable.size < uris.size) throw SecurityException("the shared file is not readable")
        if (text.isBlank() && readable.isEmpty()) return@execute promise.resolve(null)
        val files = Arguments.createArray()
        for (uri in readable) files.pushMap(fileOf(context, uri))
        val content = Arguments.createMap()
        content.putString("text", text)
        content.putArray("files", files)
        promise.resolve(content)
      } catch (error: Exception) {
        promise.reject("share_failed", error.message ?: "the shared files could not be read", error)
      }
    }
  }

  private fun streamsOf(intent: Intent): List<Uri> =
    if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
      IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
    } else {
      listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
    }

  private fun isForeign(uri: Uri): Boolean =
    uri.scheme == ContentResolver.SCHEME_CONTENT && uri.authority?.substringAfterLast('@')?.startsWith(context.packageName) == false

  companion object {
    private val executor = Executors.newSingleThreadExecutor()

    fun isShare(intent: Intent): Boolean = intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE
  }
}
