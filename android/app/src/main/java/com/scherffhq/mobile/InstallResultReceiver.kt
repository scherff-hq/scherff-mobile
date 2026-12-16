package com.scherffhq.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.util.Log
import androidx.core.content.IntentCompat

class InstallResultReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
    val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
    Log.i(TAG, "install status $status $message")
    if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) {
      ApkInstallerModule.emitResult(status, message)
      return
    }
    val confirm = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
    if (confirm == null) {
      ApkInstallerModule.emitResult(PackageInstaller.STATUS_FAILURE, "the installer sent no confirmation screen")
      return
    }
    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
      context.startActivity(confirm)
    } catch (error: RuntimeException) {
      Log.w(TAG, "confirmation screen did not start", error)
      ApkInstallerModule.emitResult(PackageInstaller.STATUS_FAILURE, error.message ?: "the confirmation screen did not start")
    }
  }

  private companion object {
    const val TAG = "ApkInstaller"
  }
}
