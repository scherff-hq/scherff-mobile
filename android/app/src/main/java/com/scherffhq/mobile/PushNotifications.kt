package com.scherffhq.mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.content.getSystemService

object PushNotifications {
  const val CHANNEL_REPLIES = "replies"
  const val CHANNEL_URGENT = "urgent"
  const val KIND_URGENT = "control_urgent"

  private const val GROUP = "scherff.messages"
  private const val SUMMARY_ID = 1
  private const val CHILD_ID = 2

  fun ensureChannels(context: Context) {
    val manager = context.getSystemService<NotificationManager>() ?: return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_REPLIES, context.getString(R.string.channel_replies), NotificationManager.IMPORTANCE_HIGH).apply { setShowBadge(true) },
    )
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_URGENT, context.getString(R.string.channel_urgent), NotificationManager.IMPORTANCE_HIGH).apply { setShowBadge(true) },
    )
  }

  fun show(context: Context, data: Map<String, String>) {
    val manager = context.getSystemService<NotificationManager>() ?: return
    val conversationId = data["conversationId"] ?: return
    val total = data["totalUnread"]?.toIntOrNull() ?: 1
    ensureChannels(context)
    val channel = if (data["kind"] == KIND_URGENT) CHANNEL_URGENT else CHANNEL_REPLIES
    val preview = data["preview"] ?: ""
    val child = NotificationCompat.Builder(context, channel)
      .setSmallIcon(R.drawable.ic_stat_scherff)
      .setContentTitle(data["title"] ?: context.getString(R.string.app_name))
      .setContentText(preview)
      .setStyle(NotificationCompat.BigTextStyle().bigText(preview))
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setGroup(GROUP)
      .setAutoCancel(true)
      .setContentIntent(open(context, conversationId))
      .build()
    manager.notify(conversationId, CHILD_ID, child)
    summarize(context, manager, total)
  }

  fun clear(context: Context, conversationId: String, total: Int) {
    val manager = context.getSystemService<NotificationManager>() ?: return
    manager.cancel(conversationId, CHILD_ID)
    summarize(context, manager, total)
  }

  fun clearAll(context: Context) {
    context.getSystemService<NotificationManager>()?.cancelAll()
  }

  private fun summarize(context: Context, manager: NotificationManager, total: Int) {
    val children = manager.activeNotifications.count { it.id == CHILD_ID && it.tag != null }
    if (children == 0 || total <= 0) {
      manager.cancel(SUMMARY_ID)
      return
    }
    val summary = NotificationCompat.Builder(context, CHANNEL_REPLIES)
      .setSmallIcon(R.drawable.ic_stat_scherff)
      .setContentTitle(context.getString(R.string.app_name))
      .setContentText(context.resources.getQuantityString(R.plurals.unread_count, total, total))
      .setNumber(total)
      .setBadgeIconType(NotificationCompat.BADGE_ICON_SMALL)
      .setGroup(GROUP)
      .setGroupSummary(true)
      .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
      .setOnlyAlertOnce(true)
      .setAutoCancel(true)
      .setContentIntent(open(context, null))
      .build()
    manager.notify(SUMMARY_ID, summary)
  }

  private fun open(context: Context, conversationId: String?): PendingIntent {
    val link = if (conversationId == null) null else Uri.parse("scherff://chat/$conversationId")
    val intent = Intent(Intent.ACTION_VIEW, link, context, MainActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(
      context,
      conversationId?.hashCode() ?: 0,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
