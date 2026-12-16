package com.scherffhq.mobile

import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.pm.PackageInfoCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.lang.ref.WeakReference
import java.util.concurrent.Executors

class ApkInstallerModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  init {
    active = WeakReference(context)
  }

  override fun getName(): String = "ApkInstaller"

  override fun getConstants(): Map<String, Any> {
    val info = context.packageManager.getPackageInfo(context.packageName, 0)
    return mapOf(
      "versionCode" to PackageInfoCompat.getLongVersionCode(info).toDouble(),
      "versionName" to (info.versionName ?: ""),
      "apkFolder" to APK_FOLDER,
    )
  }

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  @ReactMethod
  fun install(path: String, promise: Promise) {
    val file = File(path)
    val allowed = File(context.cacheDir, APK_FOLDER).canonicalPath + File.separator
    if (!file.canonicalPath.startsWith(allowed) || !file.isFile) {
      promise.reject("invalid_path", "not a downloaded update")
      return
    }
    if (!context.packageManager.canRequestPackageInstalls()) {
      val settings = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
      settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(settings)
      promise.reject("permission", "installing from this app is not allowed yet")
      return
    }
    executor.execute { commit(file, promise) }
  }

  private fun commit(file: File, promise: Promise) {
    val installer = context.packageManager.packageInstaller
    var sessionId = -1
    try {
      verify(file)
      val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
      params.setAppPackageName(context.packageName)
      sessionId = installer.createSession(params)
      installer.openSession(sessionId).use { session ->
        file.inputStream().use { input ->
          session.openWrite("update.apk", 0, file.length()).use { output ->
            input.copyTo(output)
            session.fsync(output)
          }
        }
        val result = Intent(context, InstallResultReceiver::class.java).setPackage(context.packageName)
        val pending = PendingIntent.getBroadcast(context, sessionId, result, PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        session.commit(pending.intentSender)
      }
      promise.resolve(null)
    } catch (error: Exception) {
      if (sessionId >= 0) runCatching { installer.abandonSession(sessionId) }
      promise.reject("install_failed", error.message ?: "the update could not be installed", error)
    }
  }

  private fun verify(file: File) {
    val manager = context.packageManager
    val flags = signingFlags()
    val archive = manager.getPackageArchiveInfo(file.path, flags) ?: throw IllegalStateException("not a valid update package")
    val installed = manager.getPackageInfo(context.packageName, flags)
    if (archive.packageName != context.packageName) throw IllegalStateException("the update is for another app")
    if (PackageInfoCompat.getLongVersionCode(archive) <= PackageInfoCompat.getLongVersionCode(installed)) {
      throw IllegalStateException("the update is not newer than the installed version")
    }
    if (!sameSigner(archive, installed)) throw IllegalStateException("the update is signed with another key")
  }

  @Suppress("DEPRECATION")
  private fun signingFlags(): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

  @Suppress("DEPRECATION")
  private fun sameSigner(archive: PackageInfo, installed: PackageInfo): Boolean {
    val ours = signers(installed) ?: return false
    val theirs = signers(archive) ?: return false
    return ours.isNotEmpty() && ours == theirs
  }

  @Suppress("DEPRECATION")
  private fun signers(info: PackageInfo): Set<String>? {
    val signatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.signingInfo?.apkContentsSigners else info.signatures
    return signatures?.map { it.toCharsString() }?.toSet()
  }

  companion object {
    const val APK_FOLDER = "apk-updates"
    const val RESULT_EVENT = "ApkInstallResult"
    private val executor = Executors.newSingleThreadExecutor()
    @Volatile private var active: WeakReference<ReactApplicationContext>? = null

    fun emitResult(status: Int, message: String?) {
      val context = active?.get() ?: return
      if (!context.hasActiveReactInstance()) return
      val payload = Arguments.createMap()
      payload.putInt("status", status)
      payload.putString("message", message ?: "")
      context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(RESULT_EVENT, payload)
    }
  }
}
