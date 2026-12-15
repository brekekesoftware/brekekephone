package com.brekeke.phonedev.utils;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.annotation.Nullable;
import com.brekeke.phonedev.MainActivity;
import com.brekeke.phonedev.R;
import java.util.Locale;
import java.util.regex.Pattern;

// Android 17 local network permission (proposal v2.19 04).
// An app that targets Android 17 (API 37) cannot reach an address on the local network (LAN)
// until the user allows ACCESS_LOCAL_NETWORK; a TCP connect then only times out, which looks like
// "the PBX is down". An app that targets 36 or lower keeps LAN access through INTERNET, and Google
// says not to ask for the permission before targeting 37. So everything here is off until
// android/build.gradle targetSdkVersion is 37 (android/app/build.gradle only adds the manifest
// permission then).
// https://developer.android.com/privacy-and-security/local-network-permission

public class LocalNetwork {
  public static final String PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK";
  public static final int SDK_ANDROID_17 = 37;
  // MainActivity opened from the "Allow" button of the notification asks for the permission
  public static final String EXTRA_ASK = "brekekeAskLocalNetwork";
  public static final int REQUEST_CODE = 4569;
  private static final String CHANNEL_ID = "brekeke_local_network";
  private static final int NOTIFICATION_ID = 4568;

  // the permission is needed: Android 17 or later and the app targets 37 or later
  public static boolean enforced(Context ctx) {
    return Build.VERSION.SDK_INT >= SDK_ANDROID_17
        && ctx.getApplicationInfo().targetSdkVersion >= SDK_ANDROID_17;
  }

  public static boolean allowed(Context ctx) {
    return !enforced(ctx)
        || ctx.checkSelfPermission(PERMISSION) == PackageManager.PERMISSION_GRANTED;
  }

  // a connection to this host would be blocked by Android
  public static boolean blocked(Context ctx, @Nullable String host) {
    return isLanHost(host) && !allowed(ctx);
  }

  private static final Pattern IPV4 =
      Pattern.compile("^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$");

  // same rules as src/utils/lanHost.ts: a text check only, no DNS lookup (a lookup at every start
  // would slow the start); a public name that points to a private address is not caught here
  public static boolean isLanHost(@Nullable String host) {
    if (host == null) {
      return false;
    }
    String h = host.trim().toLowerCase(Locale.ROOT);
    if (h.startsWith("[") && h.endsWith("]")) {
      h = h.substring(1, h.length() - 1);
    }
    if (h.endsWith(".")) {
      h = h.substring(0, h.length() - 1);
    }
    if (h.isEmpty() || h.equals("localhost")) {
      return false;
    }
    if (h.contains(":")) {
      // IPv6: unique local fc00::/7 and link local fe80::/10
      return h.startsWith("fc") || h.startsWith("fd") || h.matches("^fe[89ab][0-9a-f]?:.*");
    }
    var m = IPV4.matcher(h);
    if (m.matches()) {
      int a = Integer.parseInt(m.group(1));
      int b = Integer.parseInt(m.group(2));
      return a == 10
          || (a == 172 && b >= 16 && b <= 31)
          || (a == 192 && b == 168)
          || (a == 169 && b == 254);
    }
    return h.endsWith(".local") || !h.contains(".");
  }

  // ask Android, or open the app's permission page when Android will not show its dialog again
  public static void request(Activity a) {
    if (allowed(a)) {
      return;
    }
    SharedPreferences p = a.getSharedPreferences("brekeke_local_network", Context.MODE_PRIVATE);
    if (p.getBoolean("asked", false) && !a.shouldShowRequestPermissionRationale(PERMISSION)) {
      openSettings(a);
      return;
    }
    p.edit().putBoolean("asked", true).apply();
    a.requestPermissions(new String[] {PERMISSION}, REQUEST_CODE);
  }

  public static void openSettings(Context ctx) {
    var i =
        new Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + ctx.getPackageName()));
    i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    ctx.startActivity(i);
  }

  // the LPC service starts at boot and never passes through the app screens, so it says itself
  // that the permission is missing: one notification with an Allow button, no retry
  public static void showBlockedNotification(Context ctx) {
    var manager = ctx.getSystemService(NotificationManager.class);
    if (manager == null) {
      return;
    }
    // minSdk is 27, channels always exist
    manager.createNotificationChannel(
        new NotificationChannel(
            CHANNEL_ID, L.localNetworkNotAllowed(), NotificationManager.IMPORTANCE_DEFAULT));
    var open = new Intent(ctx, MainActivity.class);
    open.putExtra(EXTRA_ASK, true);
    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    var pi =
        PendingIntent.getActivity(
            ctx,
            NOTIFICATION_ID,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    Notification n =
        new Notification.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(L.localNetworkNotAllowed())
            .setContentText(L.localNetworkNotAllowedHelp())
            .setStyle(new Notification.BigTextStyle().bigText(L.localNetworkNotAllowedHelp()))
            .setContentIntent(pi)
            .addAction(new Notification.Action.Builder(null, L.allow(), pi).build())
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .build();
    manager.notify(NOTIFICATION_ID, n);
  }

  public static void cancelBlockedNotification(Context ctx) {
    var manager = ctx.getSystemService(NotificationManager.class);
    if (manager != null) {
      manager.cancel(NOTIFICATION_ID);
    }
  }
}
