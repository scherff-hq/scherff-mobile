package com.scherffhq.mobile

import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

class VoiceRecorderModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private var recorder: MediaRecorder? = null
  private var startedAt = 0L

  override fun getName(): String = "VoiceRecorder"

  @Synchronized
  @ReactMethod
  fun start(promise: Promise) {
    release()
    val file = File(context.cacheDir, FILE_NAME)
    file.delete()
    val next = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(context) else MediaRecorder()
    try {
      next.setAudioSource(MediaRecorder.AudioSource.MIC)
      next.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      next.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      next.setAudioChannels(1)
      next.setAudioSamplingRate(SAMPLE_RATE)
      next.setAudioEncodingBitRate(BIT_RATE)
      next.setOutputFile(file.absolutePath)
      next.prepare()
      next.start()
    } catch (error: Exception) {
      runCatching { next.release() }
      file.delete()
      promise.reject("start_failed", error.message ?: "the recorder could not start", error)
      return
    }
    recorder = next
    startedAt = SystemClock.elapsedRealtime()
    promise.resolve(file.absolutePath)
  }

  @Synchronized
  @ReactMethod
  fun stop(promise: Promise) {
    val active = recorder ?: return promise.reject("not_recording", "not recording")
    recorder = null
    val file = File(context.cacheDir, FILE_NAME)
    try {
      active.stop()
    } catch (error: Exception) {
      file.delete()
      promise.reject("too_short", error.message ?: "the recording is too short", error)
      return
    } finally {
      runCatching { active.release() }
    }
    val result = Arguments.createMap()
    result.putString("uri", "file://${file.absolutePath}")
    result.putDouble("durationMs", (SystemClock.elapsedRealtime() - startedAt).toDouble())
    promise.resolve(result)
  }

  @Synchronized
  @ReactMethod
  fun cancel(promise: Promise) {
    release()
    File(context.cacheDir, FILE_NAME).delete()
    promise.resolve(null)
  }

  override fun invalidate() {
    release()
    super.invalidate()
  }

  private fun release() {
    val active = recorder ?: return
    recorder = null
    runCatching { active.stop() }
    runCatching { active.release() }
  }

  private companion object {
    const val FILE_NAME = "voice.m4a"
    const val SAMPLE_RATE = 16000
    const val BIT_RATE = 64000
  }
}
