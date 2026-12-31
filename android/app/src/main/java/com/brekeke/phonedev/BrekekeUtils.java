package com.brekeke.phonedev;

import static android.content.Context.TELECOM_SERVICE;
import static androidx.core.content.ContextCompat.checkSelfPermission;

import android.Manifest.permission;
import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.PowerManager;
import android.os.PowerManager.WakeLock;
import android.os.SystemClock;
import android.provider.CallLog;
import android.telecom.Connection;
import android.text.TextUtils;
import android.webkit.CookieManager;
import android.webkit.WebStorage;
import android.webkit.WebView;
import androidx.core.app.NotificationManagerCompat;
import com.brekeke.phonedev.activity.ExitActivity;
import com.brekeke.phonedev.activity.IncomingCallActivity;
import com.brekeke.phonedev.lpc.BrekekeLpcService;
import com.brekeke.phonedev.lpc.LpcUtils;
import com.brekeke.phonedev.push_notification.BrekekeMessagingService;
import com.brekeke.phonedev.utils.Account;
import com.brekeke.phonedev.utils.CallRules;
import com.brekeke.phonedev.utils.Ctx;
import com.brekeke.phonedev.utils.Emitter;
import com.brekeke.phonedev.utils.L;
import com.brekeke.phonedev.utils.PN;
import com.brekeke.phonedev.utils.Perm;
import com.brekeke.phonedev.utils.Ringtone;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableArray;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.UiThreadUtil;
import io.wazo.callkeep.RNCallKeepModule;
import io.wazo.callkeep.VoiceConnectionService;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.json.JSONObject;


public class BrekekeUtils extends NativeBrekekeUtilsSpec {

  public static String lastConnMsg = "";
  public static boolean lastConnFailure = false, lastCallWeak = false;
  private static String TAG = "[BrekekeUtils]";

  public static WakeLock wl;

  // Dedup incoming call push notifications by compound key (pn-id + time)
  // Both LPC and FCM call onFcmMessageReceived() independently for the same call,
  // causing duplicate incoming call UI. This map tracks which key has been processed.
  // Using compound key (pn-id + time) instead of pn-id alone because pn-id resets
  // to 1,2,3... after PBX restart, but time is always different for each call.
  // Using ConcurrentHashMap because LPC runs on its socket thread while FCM runs on
  // FirebaseMessagingService thread — both can call onFcmMessageReceived() concurrently.
  // Cache is cleared on user logout via clearProcessedPnIds().
  // The value is the callkeepUuid assigned to that key, so the duplicate copy can be stamped with
  // the same uuid instead of reaching js without one.
  private static final ConcurrentHashMap<String, String> processedPnIds = new ConcurrentHashMap<>();
  // [pnId] -> callkeepUuid of the live call, and the uuids whose screen was started without a push:
  // a push and the SIP invite of one call must not show two screens
  private static final ConcurrentHashMap<String, String> pnIdOwners = new ConcurrentHashMap<>();
  private static final ConcurrentHashMap<String, Boolean> noPushUuids = new ConcurrentHashMap<>();

  public static void acquireWakeLock() {
    // same as isLocked: wl is null in a process android started without the rn module
    // or a pn, so it must be inited here - dropping this brings a null wl crash back
    initStaticServices();
    if (wl != null && !wl.isHeld()) {
      Emitter.debug("calling wl.acquire()");
      wl.acquire();
    }
  }

  public static void releaseWakeLock() {
    initStaticServices();
    if (wl != null && wl.isHeld()) {
      Emitter.debug("calling wl.release()");
      wl.release();
    }
  }

  public static Activity main;

  public static KeyguardManager km;

  public static boolean isAppActive = false;
  public static boolean isAppActiveLocked = false;
  public static boolean firstShowCallAppActive = false;
  public static boolean phoneappliEnabled = false;
  public static boolean aiphoneNurseCallEnabled = false;
  public static boolean webviewLogEnabled = false;
  public static String userAgentConfig = null;
  // last pbx webphone.call.* config, for call screens opened after sign-in
  public static JSONObject pbxConfig = null;
  private static long lastActivityLaunchAt = 0;

  BrekekeUtils(ReactApplicationContext ctx) {
    super(ctx);
    Ctx.wakeFromMainRn(ctx);
    initStaticServices();
  }

  @Override
  public void initialize() {
    super.initialize();
    Emitter.init();
  }

  @Override
  public String getName() {
    return NAME;
  }

  // [callkeepUuid] -> display/answerCall/rejectCall
  public static Map<String, String> userActions = new HashMap<String, String>();

  public static void initStaticServices() {
    var ctx = Ctx.app();
    if (ctx == null) {
      return;
    }
    if (wl == null) {
      var pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
      wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BrekekePhone::BrekekeUtils");
    }
    if (km == null) {
      km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
    }
  }

  public static void putUserActionRejectCall(String uuid) {
    try {
      userActions.put(uuid, "rejectCall");
    } catch (Exception e) {
    }
  }

  public static void putUserActionAnswerCall(String uuid) {
    try {
      userActions.put(uuid, "answerCall");
    } catch (Exception e) {
    }
  }

  public static boolean isImageUrl(String url) {
    // same addresses as src/utils/checkImageUrl.ts. The default image url from UC, or from the UC
    // built into the PBX (/pbx/image):
    // https://dev01.brekeke.com:8443/uc/image?ACTION=DOWNLOAD&tenant=nam&user=1003&dlk=ltt3&SIZE=40
    if (url.toLowerCase().contains("/image?action=download&tenant")) {
      return true;
    }
    try {
      var aURL = new URL(url.toLowerCase());
      var p = Pattern.compile("\\.(jpeg|jpg|gif|png)$");
      var m = p.matcher(aURL.getPath());
      return m.find();
    } catch (Exception e) {
      e.printStackTrace();
      return false;
    }
  }

  // interval for the case js set rejectCall even before activity start/starting
  public static Map<String, String> destroyedUuids = new HashMap<String, String>();

  public static void intervalCheckRejectCall(String uuid) {
    var h = Ctx.h();
    h.postDelayed(
        new Runnable() {
          @Override
          public void run() {
            if ("rejectCall".equals(userActions.get(uuid))) {
              remove(uuid);
            }
            if (destroyedUuids.containsKey(uuid) || elapsed >= 60000) {
              return;
            }
            elapsed += 1000;
            h.postDelayed(this, 1000);
          }

          // check in 60s
          private int elapsed = 0;
        },
        1000);
  }

  public static void onFcmMessageReceived(Map<String, String> m) {
    // check if it is a PN for incoming call
    var pnId = PN.id(m);
    if (pnId == null) {
      return;
    }
    // dedup by compound key: pn-id + time
    // same call from LPC and FCM has identical pn-id and time
    var time = PN.time(m);
    var dedupKey = time != null ? pnId + "_" + time : pnId;
    // generate before claiming the key so the claim itself carries the uuid
    var uuid = UUID.randomUUID().toString().toUpperCase();
    var claimed = processedPnIds.putIfAbsent(dedupKey, uuid);
    if (claimed != null) {
      // the other channel (lpc/fcm) already created the callkeep call for this pn. both copies are
      // forwarded to js anyway, so stamp the uuid it assigned - without it js drops this copy as
      // "without callkeepUuid" after it has already claimed the pn-id, and the call is never
      // signed in / connected
      m.put("callkeepUuid", claimed);
      Emitter.debug("onFcmMessageReceived skip duplicate key=" + dedupKey);
      return;
    }
    if (Account.find(m) == null) {
      Emitter.error("onFcmMessageReceived", "account 404");
      processedPnIds.remove(dedupKey);
      return;
    }
    // put callkeepUuid into the bundle before initStaticServices so downstream readers
    // (CallKeep display, JS lpcPnMessage listener) always see a valid uuid
    var now = new SimpleDateFormat("HH:mm:ss.SSS", Locale.getDefault()).format(new Date());
    m.put("callkeepAt", now);
    m.put("callkeepUuid", uuid);
    // js refuses to switch account while a call is alive, so this call can never be
    // answered. js can only refuse after the screen is already displayed, which shows
    // as a flash. do it here instead, before anything is displayed. the pn is still
    // forwarded to js, which adds the missed call to the history
    if (Account.hasSignedIn()
        && !Account.isSignedIn(m)
        && (jsCallsSize > 0 || activitiesSize > 0)) {
      Emitter.debug("onFcmMessageReceived reject pn of another account during call id=" + pnId);
      putUserActionRejectCall(uuid);
      return;
    }
    var owner = CallRules.claimByPush(pnIdOwners, noPushUuids, pnId, uuid);
    if (!owner.equals(uuid)) {
      // the sip invite came first and already shows the screen of this call
      m.put("callkeepUuid", owner);
      processedPnIds.put(dedupKey, owner);
      Emitter.debug("onFcmMessageReceived screen already shown without pn id=" + pnId);
      return;
    }
    // init services if not
    initStaticServices();
    acquireWakeLock();
    // setup callkeep and display
    var ctx = Ctx.app();
    RNCallKeepModule.registerPhoneAccount(ctx);
    prepareCallScreen(uuid, m);
    // board incoming-name-loading: no name in the push reads 'Incoming call', not 'Loading...'
    var callerName = PN.callerName(m);
    RNCallKeepModule.staticDisplayIncomingCall(
        uuid,
        "Brekeke Phone",
        TextUtils.isEmpty(callerName) ? L.incomingCall() : callerName,
        false,
        null);
  }

  // telecom runs the callback from onShowIncomingCallUi; without it no native call screen shows
  private static void prepareCallScreen(String uuid, Map<String, String> m) {
    var ctx = Ctx.app();
    // try to run onShowIncomingCall if there is already an ongoing call
    var onShowIncomingCall =
        (Runnable)
            () -> {
              var a = userActions.get(uuid);
              if (a != null) {
                if ("rejectCall".equals(a)) {
                  RNCallKeepModule.staticEndCall(uuid, ctx);
                }
                return;
              }
              userActions.put(uuid, "display");
              activitiesSize++;
              lastActivityLaunchAt = SystemClock.elapsedRealtime();
              UiThreadUtil.runOnUiThread(() -> updateBtnUnlockLabels());
              if (activitiesSize == 1) {
                firstShowCallAppActive = isAppActive || isAppActiveLocked;
              }
              var i = new Intent(ctx, IncomingCallActivity.class);
              i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
              i.putExtra("data", new HashMap<>(m));
              ctx.startActivity(i);
            };
    if (CallRules.isOrphanedActivitiesSize(
        activitiesSize,
        activities.isEmpty(),
        RNCallKeepModule.onShowIncomingCallUiCallbacks.isEmpty(),
        SystemClock.elapsedRealtime() - lastActivityLaunchAt)) {
      Emitter.debug(
          "prepareCallScreen: reset orphaned activitiesSize from " + activitiesSize + " to 0");
      activitiesSize = 0;
    }
    if (VoiceConnectionService.currentConnections.size() > 0
        || RNCallKeepModule.onShowIncomingCallUiCallbacks.size() > 0
        || activitiesSize > 0) {
      onShowIncomingCall.run();
    }
    RNCallKeepModule.onShowIncomingCallUiCallbacks.put(uuid, onShowIncomingCall);
    RNCallKeepModule.onRejectCallbacks.put(uuid, () -> onPassiveReject(uuid));
  }

  // when an incoming GSM call is ringing
  //    if another incoming Brekeke Phone call comes
  //    it will be automatically rejected by the system
  // we will manually fire the rejectCall event here
  // there may be duplicated events in some cases, need to test more
  public static void onPassiveReject(String uuid) {
    Emitter.debug("onPassiveReject uuid=" + uuid);
    Emitter.emit("rejectCall", uuid);
    staticCloseIncomingCall(uuid);
  }

  public static void removeCallKeepCallbacks(String uuid) {
    pnIdOwners.values().remove(uuid);
    noPushUuids.remove(uuid);
    try {
      RNCallKeepModule.onShowIncomingCallUiCallbacks.remove(uuid);
    } catch (Exception e) {
    }
    try {
      RNCallKeepModule.onRejectCallbacks.remove(uuid);
    } catch (Exception e) {
    }
  }

  public static void tryExitClearTask() {
    if (!activities.isEmpty() || jsCallsSize > activitiesSize) {
      return;
    }
    if (!firstShowCallAppActive) {
      try {
        main.moveTaskToBack(true);
      } catch (Exception e) {
      }
    }
    if (main == null) {
      var ctx = Ctx.app();
      var i = new Intent(ctx, ExitActivity.class);
      i.addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK
              | Intent.FLAG_ACTIVITY_CLEAR_TASK
              | Intent.FLAG_ACTIVITY_NO_ANIMATION
              | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
      ctx.startActivity(i);
    }
  }

  public static boolean isLocked() {
    // android can recreate IncomingCallActivity in a process where neither the rn module
    // constructor nor onFcmMessageReceived ran, so km is null and onCreate crashes. init
    // it here too - dropping this init or null check brings the launch crash back
    initStaticServices();
    return km != null && (km.isKeyguardLocked() || km.isDeviceLocked());
  }

  //
  // manage all IncomingCallActivity
  public static ArrayList<IncomingCallActivity> activities = new ArrayList<>();
  // manually manage activities size:
  // try to increase BEFORE contructing the intent, the above activities is add AFTER constructing
  public static int activitiesSize = 0;
  // calls size from js, this may be different with
  // activitiesSize in some cases: out going call...
  public static int jsCallsSize = 0;
  // board incoming-android-waiting: js calls that are answered; a call answered in the app has no
  // ring page, so activities alone miss it and the 2nd ring page said 'Answer'
  public static int jsAnsweredSize = 0;

  public static void remove(String uuid) {
    removeCallKeepCallbacks(uuid);
    if (uuid != null) {
      pendingCaller.remove(uuid);
      pendingPassedBy.remove(uuid);
      pendingLine.remove(uuid);
    }
    var a = at(uuid);
    Emitter.debug("remove a==null " + (a == null));
    if (a == null) {
      return;
    }
    try {
      activities.remove(index(uuid));
    } catch (Exception e) {
    }
    if (activitiesSize == 1 && !a.answered) {
      tryExitClearTask();
    }
    try {
      a.forceFinish();
    } catch (Exception e) {
    }
  }

  public static void removeAll() {
    Emitter.debug("removeAll");
    Ringtone.stop();
    if (activities.size() <= 0) {
      return;
    }
    var atLeastOneAnswerPressed = false;
    try {
      for (var a : activities) {
        atLeastOneAnswerPressed = atLeastOneAnswerPressed || a.answered;
        a.forceFinish();
        removeCallKeepCallbacks(a.uuid);
      }
      activities.clear();
    } catch (Exception e) {
    }
    if (!atLeastOneAnswerPressed) {
      tryExitClearTask();
    }
  }

  public static void staticCloseIncomingCall(String uuid) {
    Emitter.debug("staticCloseIncomingCall");
    try {
      at(uuid).answered = false;
    } catch (Exception e) {
    }
    putUserActionRejectCall(uuid);
    remove(uuid);
  }

  private static IncomingCallActivity at(String uuid) {
    try {
      for (var a : activities) {
        if (a.uuid.equals(uuid)) {
          return a;
        }
      }
    } catch (Exception e) {
    }
    return null;
  }

  private static int index(String uuid) {
    try {
      int i = 0;
      for (var a : activities) {
        if (a.uuid.equals(uuid)) {
          return i;
        }
        i++;
      }
    } catch (Exception e) {
    }
    return -1;
  }

  public static boolean hasOtherAnsweredCall(String uuid) {
    try {
      for (var a : activities) {
        if (a.answered && !a.uuid.equalsIgnoreCase(uuid)) {
          return true;
        }
      }
    } catch (Exception e) {
    }
    try {
      for (var e : VoiceConnectionService.currentConnections.entrySet()) {
        if (e.getKey().equalsIgnoreCase(uuid)) {
          continue;
        }
        var s = e.getValue().getState();
        if (s == Connection.STATE_ACTIVE
            || s == Connection.STATE_HOLDING
            || s == Connection.STATE_DIALING) {
          return true;
        }
      }
    } catch (Exception e) {
    }
    return false;
  }

  public static boolean anyCallAnswered() {
    try {
      for (var a : activities) {
        if (a.answered) {
          return true;
        }
      }
    } catch (Exception e) {
    }
    return false;
  }

  private static boolean allCallsDestroyed() {
    try {
      for (var a : activities) {
        if (!a.destroyed) {
          return false;
        }
      }
    } catch (Exception e) {
    }
    return true;
  }

  public static void onActivityDestroy(String uuid) {
    activitiesSize--;
    updateBtnUnlockLabels();
    try {
      destroyedUuids.put(uuid, "destroyed");
    } catch (Exception e) {
    }
    if (activitiesSize == 0 || anyCallAnswered() || allCallsDestroyed()) {
      Ringtone.stop();
    }
    if (activitiesSize == 0 && jsCallsSize == 0) {
      releaseWakeLock();
    }
  }

  public static void updateBtnUnlockLabels() {
    try {
      for (var a : activities) {
        try {
          a.updateBtnUnlockLabel();
        } catch (Exception e) {
        }
      }
    } catch (Exception e) {
    }
  }

  public static boolean checkReadPhonePermission() {
    var ctx = Ctx.app();
    if (checkSelfPermission(ctx, permission.READ_PHONE_NUMBERS)
        == PackageManager.PERMISSION_GRANTED) {
      return true;
    }
    return false;
  }

  public static boolean checkNotificationPermission() {
    var ctx = Ctx.app();
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      return checkSelfPermission(ctx, permission.POST_NOTIFICATIONS)
          == PackageManager.PERMISSION_GRANTED;
    }
    return NotificationManagerCompat.from(ctx).areNotificationsEnabled();
  }

  public static boolean toBoolean(String s) {
    if (TextUtils.isEmpty(s)) {
      return false;
    }
    var l = s.toLowerCase();
    return l.equals("on") || l.equals("true") || l.equals("1") || Boolean.parseBoolean(l);
  }

  public static boolean isUserAgentConfig() {
    return BrekekeUtils.userAgentConfig != null && !BrekekeUtils.userAgentConfig.equals("");
  }

  // ==========================================================================
  // react methods

  // ==========================================================================
  // permissions

  @ReactMethod
  public void permCheckOverlay(Promise p) {
    p.resolve(Perm.check(Perm.Overlay));
  }

  @ReactMethod
  public void permRequestOverlay(Promise p) {
    Perm.request(Perm.Overlay, p);
  }

  @ReactMethod
  public void permCheckIgnoringBatteryOptimizations(Promise p) {
    p.resolve(Perm.check(Perm.IgnoringBatteryOptimizations));
  }

  @ReactMethod
  public void permRequestIgnoringBatteryOptimizations(Promise p) {
    Perm.request(Perm.IgnoringBatteryOptimizations, p);
  }

  // "Show on lock screen"
  // "Open new window when running in background"
  // "Displaying popup windows while running in the background"
  @ReactMethod
  public void permCheckAndroidLpc(Promise p) {
    p.resolve(Perm.check(Perm.AndroidLpc));
  }

  @ReactMethod
  public void permRequestAndroidLpc(Promise p) {
    Perm.request(Perm.AndroidLpc, p);
  }

  @ReactMethod
  public void permDefaultDialer(Promise p) {
    // A1: the app no longer asks to be the default phone app: its in-call
    // service was a stub, so SIM calls had no call screen. Kept for the spec.
    p.resolve("Not requested");
  }

  @ReactMethod
  public void updateAnyHoldLoading(boolean isAnyHoldLoading) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            for (var a : activities) {
              try {
                a.updateEnableSwitchCall(!isAnyHoldLoading);
              } catch (Exception e) {
              }
            }
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void toast(String uuid, String m, String d, String t) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).toast(m, d, t);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void updateConnectionStatus(String msg, boolean isConnFailure, boolean isCallWeak) {
    UiThreadUtil.runOnUiThread(
        () -> {
          // the status is sent only when it changes: kept for a ring page made later
          lastConnMsg = msg;
          lastConnFailure = isConnFailure;
          lastCallWeak = isCallWeak;
          try {
            for (var a : activities) {
              try {
                a.updateConnectionStatus(msg, isConnFailure, isCallWeak);
              } catch (Exception e) {
              }
            }
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void updateRqStatus(String uuid, String name, boolean isLoading) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).updateBtnRqStatus(name, isLoading);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setUserAgentConfig(String userAgentConfig) {
    if (BrekekeUtils.userAgentConfig == null) {
      UiThreadUtil.runOnUiThread(
          () -> {
            try {
              for (var a : activities) {
                try {
                  a.setUserAgentConfig(userAgentConfig);
                } catch (Exception e) {
                  Emitter.error("a.setUserAgentConfig", e.getMessage());
                }
              }
            } catch (Exception e) {
              Emitter.error("setUserAgentConfig", e.getMessage());
            }
          });
    }
    BrekekeUtils.userAgentConfig = userAgentConfig;
  }

  private static void deleteChildren(java.io.File dir) {
    var files = dir != null ? dir.listFiles() : null;
    if (files == null) {
      return;
    }
    for (var f : files) {
      if (f.getName().equals("image_manager_disk_cache")) {
        continue;
      }
      try {
        if (f.isDirectory()) {
          deleteChildren(f);
        }
        f.delete();
      } catch (Exception e) {
        // skip any file that fails
      }
    }
  }

  @ReactMethod
  public void clearAppCache(Promise p) {
    UiThreadUtil.runOnUiThread(
        () -> {
          WebView tmp = null;
          try {
            // each WebView instance owns its own in-memory cache
            for (var a : activities) {
              try {
                if (a.webViewAvatar != null) {
                  a.webViewAvatar.clearCache(true);
                }
                if (a.webViewAvatarTalking != null) {
                  a.webViewAvatarTalking.clearCache(true);
                }
              } catch (Exception e) {
                Emitter.error("a.clearAppCache", e.getMessage());
              }
            }
            // the app wide disk cache needs any WebView instance to be cleared
            tmp = new WebView(main != null ? main : getReactApplicationContext());
            tmp.clearCache(true);
            WebStorage.getInstance().deleteAllData();
            var cm = CookieManager.getInstance();
            cm.removeAllCookies(null);
            cm.flush();
            // the Glide folder is emptied from JS by FastImage itself,
            // because the app keeps running and Glide may be writing to it
            var ctx = getReactApplicationContext();
            deleteChildren(ctx.getCacheDir());
            deleteChildren(ctx.getExternalCacheDir());
            p.resolve(true);
          } catch (Exception e) {
            Emitter.error("clearAppCache", e.getMessage());
            p.resolve(false);
          } finally {
            if (tmp != null) {
              tmp.destroy();
            }
          }
        });
  }

  @ReactMethod
  public void getInitialNotifications(Promise promise) {
    BrekekeMessagingService.getInitialNotifications(promise);
  }

  @ReactMethod
  public void isLocked(Promise p) {
    p.resolve(isLocked());
  }

  @ReactMethod
  public void getRingtoneOptions(Promise p) {
    try {
      p.resolve(Ringtone.options());
    } catch (Exception e) {
      p.reject("RINGTONE_ERROR", "Failed to get ringtone options", e);
    }
  }

  @ReactMethod
  public void startRingtone(String r, String u, String t, String h, String p, Promise promise) {
    var v = Ringtone.play(r, u, t, h, p);
    promise.resolve(v);
  }

  @ReactMethod
  public void validateRingtone(String r, String u, String t, String h, String p, Promise promise) {
    var v = Ringtone.get(r, u, t, h, p);
    if (Ringtone._default.equals(v)) {
      v = "";
    }
    promise.resolve(v);
  }

  @ReactMethod
  public void stopRingtone(Promise p) {
    Ringtone.stop();
    p.resolve(true);
  }

  @ReactMethod
  public void setAudioMode(double mode) {
    try {
      Ringtone.setAudioMode((int) mode);
    } catch (Exception e) {
    }
  }

  @ReactMethod
  public void getRingerMode(Promise p) {
    try {
      p.resolve(Ringtone.getRingerMode());
    } catch (Exception e) {
      Emitter.error("getRingerMode", e.getMessage());
      p.resolve(-1);
    }
  }

  @ReactMethod
  public void backToBackground() {
    try {
      main.moveTaskToBack(true);
    } catch (Exception e) {
    }
  }

  @ReactMethod
  public void hasIncomingCallActivity(String uuid, Promise p) {
    try {
      p.resolve(at(uuid) != null);
    } catch (Exception e) {
      p.resolve(false);
    }
  }

  @ReactMethod
  public void getIncomingCallPendingUserAction(String uuid, Promise p) {
    p.resolve(userActions.get(uuid));
  }

  // push off: no push prepares the native call screen, so js asks for it before it tells callkeep.
  // resolves the uuid that owns this call: another one when a push already shows it
  @ReactMethod
  public void prepareIncomingCallNoPush(String uuid, String jsonStr, Promise p) {
    var owner = uuid;
    try {
      if (CallRules.needsCallScreenWithoutPush(isLocked(), isAppActive)) {
        var o = new JSONObject(jsonStr);
        var m = new HashMap<String, String>();
        for (var i = o.keys(); i.hasNext(); ) {
          var k = i.next();
          m.put(k, o.optString(k));
        }
        owner = CallRules.claimWithoutPush(pnIdOwners, noPushUuids, PN.id(m), uuid);
        if (owner.equals(uuid)) {
          acquireWakeLock();
          RNCallKeepModule.registerPhoneAccount(Ctx.app());
          prepareCallScreen(uuid, m);
        }
      }
    } catch (Exception e) {
      Emitter.error("prepareIncomingCallNoPush", e.getMessage());
    }
    p.resolve(owner);
  }

  @ReactMethod
  public void closeIncomingCall(String uuid) {
    Emitter.debug("closeIncomingCall uuid=" + uuid);
    staticCloseIncomingCall(uuid);
  }

  @ReactMethod
  public void closeAllIncomingCalls() {
    Emitter.debug("closeAllIncomingCalls");
    removeAll();
  }

  @ReactMethod
  public void setSignedInAccount(String u, String t, String h, String p) {
    Account.setSignedIn(u, t, h, p);
  }

  // Clear processed PN dedup cache
  // Called from JS on user logout — safe because no calls are active at that point
  @ReactMethod
  public void clearProcessedPnIds() {
    processedPnIds.clear();
    pnIdOwners.clear();
    noPushUuids.clear();
    // the call screen buttons of the signed out account
    UiThreadUtil.runOnUiThread(() -> pbxConfig = null);
  }

  @ReactMethod
  public void setPbxConfig(String jsonStr) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            if (!jsonStr.startsWith("{")) {
              return;
            }
            var o = new JSONObject(jsonStr);
            pbxConfig = o;
            for (var a : activities) {
              try {
                a.pbxConfig = o;
                a.updateCallConfig();
              } catch (Exception e) {
              }
            }
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setCallConfig(String uuid, String jsonStr) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            if (!jsonStr.startsWith("{")) {
              return;
            }
            var a = at(uuid);
            a.callConfig = new JSONObject(jsonStr);
            a.updateCallConfig();
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setIsAppActive(boolean b1, boolean b2) {
    isAppActive = b1;
    isAppActiveLocked = b2;
  }

  @ReactMethod
  public void setTalkingAvatar(
      String uuid, String url, boolean isLarge, String urlInfo, String hc) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setImageTalkingUrl(url, isLarge, urlInfo, hc);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setRingingAvatar(String uuid, String url, String size) {
    Emitter.debug("setRingingAvatar uuid=" + uuid + " url=" + url);
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setRingingAvatar(url, size);
          } catch (Exception e) {
          }
        });
  }

  // board incoming-name-loading: the push had no caller name, the js call knows it now
  @ReactMethod
  public void setCallerName(String uuid, String name, String num) {
    UiThreadUtil.runOnUiThread(
        () -> {
          if (uuid != null) {
            pendingCaller.put(uuid, new String[] {name, num});
          }
          try {
            at(uuid).setCallerName(name, num);
          } catch (Exception e) {
          }
        });
  }

  // board incoming-passed: js often knows the caller ~10 ms before the ring page is made; keep the
  // last values per call and give them to the page once its views exist (Samsung 12-20 logcat:
  // setCallerName/setPassedBy at .784, page START at .797, so the page kept the push name)
  private static final Map<String, String[]> pendingCaller = new ConcurrentHashMap<>();
  private static final Map<String, String> pendingPassedBy = new ConcurrentHashMap<>();
  private static final Map<String, String> pendingLine = new ConcurrentHashMap<>();

  public static void applyPending(String uuid, IncomingCallActivity a) {
    if (uuid == null) {
      return;
    }
    var c = pendingCaller.remove(uuid);
    if (c != null) {
      a.setCallerName(c[0], c[1]);
    }
    var by = pendingPassedBy.remove(uuid);
    if (by != null) {
      a.setPassedBy(by);
    }
    var line = pendingLine.remove(uuid);
    if (line != null) {
      a.setLine(line);
    }
  }

  // board incoming-full: the line the call came in on ('' = none)
  @ReactMethod
  public void setLine(String uuid, String line) {
    UiThreadUtil.runOnUiThread(
        () -> {
          if (uuid != null) {
            pendingLine.put(uuid, line == null ? "" : line);
          }
          try {
            at(uuid).setLine(line);
          } catch (Exception e) {
          }
        });
  }

  // board incoming-passed: who passed this call on ('' = nobody)
  @ReactMethod
  public void setPassedBy(String uuid, String by) {
    UiThreadUtil.runOnUiThread(
        () -> {
          if (uuid != null) {
            pendingPassedBy.put(uuid, by == null ? "" : by);
          }
          try {
            at(uuid).setPassedBy(by);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setJsCallsSize(double d) {
    var n = (int) d;
    if (n > 0) {
      acquireWakeLock();
    } else if (activitiesSize == 0) {
      releaseWakeLock();
    }
    jsCallsSize = n;
    UiThreadUtil.runOnUiThread(() -> updateBtnUnlockLabels());
  }

  @ReactMethod
  public void setJsAnsweredSize(double d) {
    jsAnsweredSize = (int) d;
    UiThreadUtil.runOnUiThread(() -> updateBtnUnlockLabels());
  }

  @ReactMethod
  public void setRecordingStatus(String uuid, boolean isRecording) {
    Emitter.debug("setRecordingStatus uuid=" + uuid + " isRecording=" + isRecording);
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setRecordingStatus(isRecording);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setIsVideoCall(String uuid, boolean isVideoCall, boolean isMuted) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setBtnVideoSelected(isVideoCall, isMuted);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setOnHold(String uuid, boolean holding) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setBtnHoldSelected(holding);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setIsMute(String uuid, boolean isMute) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setBtnMuteSelected(isMute);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setSpeakerStatus(boolean isSpeakerOn) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            for (var a : activities) {
              try {
                a.setBtnSpeakerSelected(isSpeakerOn);
              } catch (Exception e) {
              }
            }
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setLocale(String locale) {
    L.set(locale);
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            for (var a : activities) {
              try {
                a.updateLabels();
              } catch (Exception e) {
              }
            }
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setPhoneappliEnabled(boolean isEnabled) {
    phoneappliEnabled = isEnabled;
  }

  @ReactMethod
  public void setAiphoneNurseCallEnabled(boolean isEnabled) {
    aiphoneNurseCallEnabled = isEnabled;
    // js reads this setting after sign in, so it can turn on while a call screen is already
    // showing a loaded page: without this the page never gets its url info for that call
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            for (var a : activities) {
              try {
                a.sendAiphonePhoneState();
              } catch (Exception e) {
              }
            }
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setWebviewLogEnabled(boolean isEnabled) {
    webviewLogEnabled = isEnabled;
  }

  @ReactMethod
  public void onCallConnected(String uuid) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).onCallConnected();
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void onCallKeepAction(String uuid, String action) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            if ("answerCall".equals(action)) {
              var a = at(uuid);
              a.onBtnAnswerClick(null);
              a.reorderToFront();
            } else if ("rejectCall".equals(action)) {
              at(uuid).onBtnRejectClick(null);
            }
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void onPageCallManage(String uuid) {
    UiThreadUtil.runOnUiThread(
        () -> {
          var toFront = at(uuid);
          Emitter.debug("onPageCallManage uuid=" + uuid + " toFront==null " + (toFront == null));
          if (toFront != null) {
            // back from another screen (call bar): keep the call menu over the video, like rn
            if (toFront.paused && toFront.isCallManageControlsHidden) {
              toFront.hasManuallyToggledCallManageControls = true;
              toFront.showCallManageControls();
              toFront.updateCallConfig();
            }
            toFront.reorderToFront();
          }
        });
  }

  // by channel, so notices posted before the app process restarted are found too
  @ReactMethod
  public void cancelMissedCallNotifications() {
    try {
      var nm = (NotificationManager) Ctx.app().getSystemService(Context.NOTIFICATION_SERVICE);
      for (var n : nm.getActiveNotifications()) {
        if ("missed_call".equals(n.getNotification().getChannelId())) {
          nm.cancel(n.getTag(), n.getId());
        }
      }
    } catch (Exception e) {
      Emitter.error("cancelMissedCallNotifications", e.getMessage());
    }
  }

  @ReactMethod
  public void insertCallLog(String number, double type) {
    var ctx = Ctx.app();
    var v = new ContentValues();
    v.put(CallLog.Calls.NUMBER, number);
    v.put(CallLog.Calls.DATE, System.currentTimeMillis());
    v.put(CallLog.Calls.TYPE, (int) type);
    v.put(CallLog.Calls.CACHED_NAME, "Brekeke Phone");
    ctx.getContentResolver().insert(CallLog.Calls.CONTENT_URI, v);
  }

  @ReactMethod
  public void systemUptimeMs(Promise p) {
    try {
      p.resolve((double) SystemClock.elapsedRealtime());
    } catch (Exception e) {
      p.resolve(-1d);
    }
  }

  // android lpc

  @ReactMethod
  public void enableLPC(
      String token,
      String tokenVoip,
      String username,
      String host,
      double port,
      ReadableArray remoteSsids,
      String localSsid,
      String tlsKeyHash) {
    var ctx = Ctx.app();
    var r = LpcUtils.convertReadableArrayToStringList(remoteSsids);
    var i =
        LpcUtils.putConfigToIntent(
            host, (int) port, token, username, tlsKeyHash, r,
            new Intent(ctx, BrekekeLpcService.class));
    // Only startForegroundService when the service isn't already running. If the app is
    // relaunched while the LPC foreground service survived, calling startForegroundService again
    // would go through onStartCommand -> startForeground and re-post the notification. When the
    // service is alive, update its config directly so account/phone switches replace the socket
    // without touching the foreground notification.
    if (BrekekeLpcService.updateRunningConfig(i)) {
      Emitter.debug("BrekekeLpcService config updated while running");
    } else {
      ctx.startForegroundService(i);
      ctx.bindService(i, LpcUtils.connection, BrekekeLpcService.BIND_AUTO_CREATE);
    }
    // update the status if the server turns lpc on or off
    if (LpcUtils.LpcCallback.cb == null) {
      LpcUtils.LpcCallback.setLpcCallback(
          v -> {
            if (!v) {
              disableLPC();
            }
          });
    }
  }

  @ReactMethod
  public void disableLPC() {
    try {
      if (BrekekeLpcService.isServiceStarted) {
        var ctx = Ctx.app();
        ctx.unbindService(LpcUtils.connection);
      }
    } catch (Exception e) {
      Emitter.error("disableLPC", e.getMessage());
    }
  }

  // android video conference

  @ReactMethod
  public void setRemoteStreams(String uuid, ReadableArray streams) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setRemoteStreams(streams);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setStreamActive(String uuid, ReadableMap stream) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setStreamActive(stream);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setLocalStream(String uuid, String streamUrl) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setLocalStream(streamUrl);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void addStreamToView(String uuid, ReadableMap stream) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).addStreamToView(stream);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void removeStreamFromView(String uuid, String vId) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).removeStreamFromView(vId);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setOptionsRemoteStream(String uuid, ReadableArray arr) {
    UiThreadUtil.runOnUiThread(
        () -> {
          try {
            at(uuid).setOptionsRemoteStream(arr);
          } catch (Exception e) {
          }
        });
  }

  @ReactMethod
  public void setShouldSkipPlayRingtone(boolean s) {
    Ringtone.shouldSkipPlayRingtone = s;
  }

  @ReactMethod
  public void shouldPlayRingtone(Promise p) {
    p.resolve(!activities.isEmpty() && !BrekekeUtils.anyCallAnswered());
  }

  @ReactMethod
  public void webrtcSetAudioEnabled(boolean enabled, String action) {}

  @ReactMethod
  public void playRBT(boolean isLoudSpeaker) {}

  @ReactMethod
  public void stopRBT(Promise p) {
    p.resolve(null);
  }

  @ReactMethod
  public void setProximityMonitoring(boolean enabled) {}

  @ReactMethod
  public void isSpeakerOn(Promise p) {
    p.resolve(false);
  }

  @ReactMethod
  public void resetAudioConfig() {}
}
