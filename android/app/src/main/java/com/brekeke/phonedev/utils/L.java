package com.brekeke.phonedev.utils;

// utils to support multiple languages
// see the related part in rn js for reference

public class L {
  // ==========================================================================
  // init

  private static String l = null;

  public static void init() {
    try {
      set(Storage.locale());
    } catch (Exception e) {
    }
  }

  public static void set(String newL) {
    l = newL;
    if (l == null) {
      l = "en";
    }
    if (!"en".equals(l) && !"ja".equals(l)) {
      l = "en";
    }
  }

  // ==========================================================================
  // labels to be used in native java code

  public static String loading() {
    return "ja".equals(l) ? "読込中..." : "Loading...";
  }

  // boards call-android-bg / call-android-locked: one row, bold title + grey hint
  public static String unlock() {
    return "ja".equals(l) ? "ロックを解除してアプリを開く" : "Unlock to open the app";
  }

  public static String unlockHint() {
    return "ja".equals(l) ? "通話は続きます" : "The call goes on";
  }

  public static String nOtherCalls(int n) {
    return "ja".equals(l) ? "他の通話 " + n + "件" : n + " other call" + (n > 1 ? "s" : "");
  }

  public static String seeAllCalls() {
    return "ja".equals(l) ? "タップしてすべての通話を表示" : "Tap to see all calls";
  }

  public static String incomingCall() {
    return "ja".equals(l) ? "着信" : "Incoming call";
  }

  // words from the RN call page (intl-en/ja), boards incoming-full / call-hold
  public static String decline() {
    return "ja".equals(l) ? "拒否" : "Decline";
  }

  public static String answer() {
    return "ja".equals(l) ? "応答" : "Answer";
  }

  public static String connecting() {
    return "ja".equals(l) ? "接続中…" : "Connecting…";
  }

  public static String transfer() {
    return "ja".equals(l) ? "転送" : "Transfer";
  }

  public static String park() {
    return "ja".equals(l) ? "パーク" : "Park";
  }

  public static String video() {
    return "ja".equals(l) ? "ビデオ" : "Video";
  }

  public static String speaker() {
    return "ja".equals(l) ? "スピーカー" : "Speaker";
  }

  public static String mute() {
    return "ja".equals(l) ? "ミュート" : "Mute";
  }

  public static String unmute() {
    return "ja".equals(l) ? "ミュート解除" : "Unmute";
  }

  public static String record() {
    return "ja".equals(l) ? "録音" : "Record";
  }

  public static String dtmf() {
    return "ja".equals(l) ? "キーパッド" : "Keypad";
  }

  public static String hold() {
    return "ja".equals(l) ? "保留" : "Hold";
  }

  public static String unhold() {
    return "ja".equals(l) ? "保留解除" : "Resume";
  }

  // boards incoming-page-loading / incoming-page-failed (ui.gR12a): the ring card words
  public static String pageLoading() {
    return "ja".equals(l) ? "読み込み中…" : "Loading…";
  }

  public static String pageFailedTitle() {
    return "ja".equals(l) ? "ページを開けませんでした" : "This page didn’t open";
  }

  public static String ringPageFailed(String host) {
    return "ja".equals(l)
        ? host + " から応答がありません。電話には応答できます。"
        : host + " did not answer. You can still answer the call.";
  }

  // board call-page-failed: the talking card words, same as the js call page (intl)
  public static String talkingPageFailed(String host) {
    return "ja".equals(l)
        ? host + " から応答がありません。接続を確認して、もう一度お試しください。"
        : host + " did not answer. Check the connection, then try again.";
  }

  public static String tryAgain() {
    return "ja".equals(l) ? "再試行" : "Try again";
  }

  // board incoming-passed (intl 'Passed on by {{$0}}')
  public static String passedOnBy(String by) {
    return "ja".equals(l) ? by + "から転送" : "Passed on by " + by;
  }

  // board call-video-held (ui.gR11b.videoHeld)
  public static String videoHeld() {
    return "ja".equals(l) ? "保留中：ビデオは止まっています" : "On hold: video paused";
  }

  // board incoming-android-waiting: a 2nd call while you talk; answering holds the first one
  public static String holdAndAnswer() {
    return "ja".equals(l) ? "保留して応答" : "Hold and answer";
  }

  public static String callIsOnHold() {
    return "ja".equals(l) ? "保留中" : "On hold";
  }

  // board call-weak
  public static String callReconnecting() {
    return "ja".equals(l) ? "再接続中…通話は続いています" : "Reconnecting… the call stays on";
  }

  // board app-android-call-perm: sheet when Answer needs an access that is off
  public static String callPermTitle() {
    return "ja".equals(l) ? "応答するには許可が必要です" : "Allow access to answer";
  }

  public static String callPermWhy() {
    return "ja".equals(l)
        ? "設定でオンにしてから、もう一度「応答」をタップしてください。"
        : "Turn these on in Settings, then tap Answer again.";
  }

  public static String permMic() {
    return "ja".equals(l) ? "マイク" : "Microphone";
  }

  public static String permMicWhy() {
    return "ja".equals(l) ? "通話で話すため" : "To talk on calls";
  }

  public static String permCamera() {
    return "ja".equals(l) ? "カメラ" : "Camera";
  }

  public static String permCameraWhy() {
    return "ja".equals(l) ? "ビデオ通話のため" : "For video calls";
  }

  public static String permNearby() {
    return "ja".equals(l) ? "付近のデバイス" : "Nearby devices";
  }

  public static String permNearbyWhy() {
    return "ja".equals(l) ? "Bluetoothヘッドセットのため" : "For Bluetooth headsets";
  }

  public static String permOff() {
    return "ja".equals(l) ? "オフ" : "Off";
  }

  public static String openSettings() {
    return "ja".equals(l) ? "設定を開く" : "Open Settings";
  }

  public static String close() {
    return "ja".equals(l) ? "閉じる" : "Close";
  }

  public static String serviceIsRunning() {
    return "ja".equals(l)
        ? "Brekeke Phoneは通話とメッセージの受信準備が整いました。"
        : "Brekeke Phone is ready to receive calls and messages";
  }

  // Android 17 local network permission, words from the v2.19 04 design board
  public static String localNetworkNotAllowed() {
    return "ja".equals(l)
        ? "ローカルネットワークが許可されていません"
        : "Local network is not allowed";
  }

  public static String localNetworkNotAllowedHelp() {
    return "ja".equals(l)
        ? "社内ネットワークのPBXにつなげません。"
        : "The app cannot reach a PBX on the office network.";
  }

  public static String allow() {
    return "ja".equals(l) ? "許可" : "Allow";
  }

  public static String serviceIsRunningInBackground() {
    // board app-notify (lpcNotifyText)
    return "ja".equals(l)
        ? "ローカルプッシュ接続（LPC）で受信できる状態です。不要な場合は、アカウント設定で無効にしてください。"
        : "Fallback local connection is active. To stop it, turn it off in Account settings.";
  }

}
