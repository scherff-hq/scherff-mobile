package com.scherffhq.mobile

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.modules.network.OkHttpClientProvider
import com.hotupdater.HotUpdater
import java.util.concurrent.TimeUnit

class MainApplication : Application(), ReactApplication {
  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList = PackageList(this).packages.apply {
        add(ApkInstallerPackage())
        add(PushPackage())
        add(FileActionsPackage())
        add(VoiceRecorderPackage())
        add(GalleryPackage())
        add(IncomingSharePackage())
      },
      jsBundleFilePath = HotUpdater.getJSBundleFile(applicationContext),
    )
  }

  override fun onCreate() {
    super.onCreate()
    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder()
        .connectTimeout(CONNECT_SECONDS, TimeUnit.SECONDS)
        .readTimeout(TRANSFER_SECONDS, TimeUnit.SECONDS)
        .writeTimeout(TRANSFER_SECONDS, TimeUnit.SECONDS)
        .build()
    }
    registerActivityLifecycleCallbacks(AppVisibility)
    PushNotifications.ensureChannels(this)
    loadReactNative(this)
  }

  private companion object {
    const val CONNECT_SECONDS = 10L
    const val TRANSFER_SECONDS = 30L
  }
}
