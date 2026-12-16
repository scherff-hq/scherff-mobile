package com.scherffhq.mobile

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class ScherffMessagingService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    PushTokenStore.save(applicationContext, token)
    PushModule.announce(token)
  }

  override fun onMessageReceived(message: RemoteMessage) {
    val data = message.data
    when (data["type"]) {
      "message" -> if (!AppVisibility.foreground) PushNotifications.show(applicationContext, data)
      "clear" -> {
        val conversationId = data["conversationId"] ?: return
        PushNotifications.clear(applicationContext, conversationId, data["totalUnread"]?.toIntOrNull() ?: 0)
      }
    }
  }
}
