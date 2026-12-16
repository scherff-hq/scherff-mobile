package com.scherffhq.mobile

import android.app.Activity
import android.app.Application
import android.os.Bundle

object AppVisibility : Application.ActivityLifecycleCallbacks {
  @Volatile
  private var started = 0

  val foreground: Boolean
    get() = started > 0

  override fun onActivityStarted(activity: Activity) {
    started += 1
  }

  override fun onActivityStopped(activity: Activity) {
    started = maxOf(0, started - 1)
  }

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}

  override fun onActivityResumed(activity: Activity) {}

  override fun onActivityPaused(activity: Activity) {}

  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}

  override fun onActivityDestroyed(activity: Activity) {}
}
