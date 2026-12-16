package com.scherffhq.mobile

import android.content.Context

object PushTokenStore {
  private const val FILE = "scherff_push"
  private const val KEY = "token"

  fun save(context: Context, token: String) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putString(KEY, token).apply()
  }

  fun read(context: Context): String? = context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getString(KEY, null)

  fun forget(context: Context) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().remove(KEY).apply()
  }
}
