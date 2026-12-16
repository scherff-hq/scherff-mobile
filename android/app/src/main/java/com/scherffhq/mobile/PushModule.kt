package com.scherffhq.mobile

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import java.lang.ref.WeakReference

class PushModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  init {
    active = WeakReference(context)
  }

  override fun getName(): String = "ScherffPush"

  override fun getConstants(): Map<String, Any> = mapOf("appId" to context.packageName)

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  @ReactMethod
  fun getToken(promise: Promise) {
    if (FirebaseApp.getApps(context).isEmpty()) {
      promise.resolve(null)
      return
    }
    FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
      if (task.isSuccessful) {
        PushTokenStore.save(context, task.result)
        promise.resolve(task.result)
      } else {
        promise.reject("token", "the push token could not be read")
      }
    }
  }

  @ReactMethod
  fun deleteToken(promise: Promise) {
    PushTokenStore.forget(context)
    if (FirebaseApp.getApps(context).isEmpty()) {
      promise.resolve(null)
      return
    }
    FirebaseMessaging.getInstance().deleteToken().addOnCompleteListener { promise.resolve(null) }
  }

  @ReactMethod
  fun clearAll() {
    PushNotifications.clearAll(context)
  }

  companion object {
    private var active: WeakReference<ReactApplicationContext>? = null

    fun announce(token: String) {
      val context = active?.get() ?: return
      if (!context.hasActiveReactInstance()) return
      context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("ScherffPushToken", token)
    }
  }
}
