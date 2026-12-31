package com.brekeke.phonedev.activity;

import android.Manifest.permission;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.pm.PackageManager;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build.VERSION;
import android.os.Build.VERSION_CODES;
import android.os.Bundle;
import android.provider.Settings;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextUtils;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.TextPaint;
import android.text.style.MetricAffectingSpan;
import android.util.ArrayMap;
import android.util.DisplayMetrics;
import android.os.Build;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.RelativeLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.cardview.widget.CardView;
import androidx.constraintlayout.widget.ConstraintLayout;
import androidx.constraintlayout.widget.ConstraintSet;
import androidx.core.content.res.ResourcesCompat;
import androidx.swiperefreshlayout.widget.CircularProgressDrawable;
import com.brekeke.phonedev.BrekekeUtils;
import com.brekeke.phonedev.BuildConfig;
import com.brekeke.phonedev.MainActivity;
import com.brekeke.phonedev.R;
import com.brekeke.phonedev.utils.Account;
import com.brekeke.phonedev.utils.Ctx;
import com.brekeke.phonedev.utils.Emitter;
import com.brekeke.phonedev.utils.Initials;
import com.brekeke.phonedev.utils.L;
import com.brekeke.phonedev.utils.PN;
import com.brekeke.phonedev.utils.Ringtone;
import com.brekeke.phonedev.utils.Toast;
import com.bumptech.glide.Glide;
import com.bumptech.glide.load.engine.DiskCacheStrategy;
import com.brekeke.phonedev.utils.LargeFont;
import com.facebook.react.bridge.ReadableArray;
import com.facebook.react.bridge.ReadableMap;
import com.oney.WebRTCModule.WebRTCView;
import io.wazo.callkeep.RNCallKeepModule;
import java.util.Map;
import java.util.Timer;
import java.util.TimerTask;
import org.json.JSONObject;

// incoming call screen
public class IncomingCallActivity extends Activity implements View.OnClickListener {
  private LinearLayout vToast;

  public void toast(String m, String d, String t) {
    Toast.show(vToast, m, d, t);
  }

  // boards incoming-page-loading / incoming-page-failed: the ring card's wait and failed blocks
  public View vWebViewAvatarLoading, vWebViewAvatarFailed;
  // board call-page-failed: the talking card's failed block (Try again loads the page again)
  public View vTalkingFailed;
  public boolean talkingPageFailed = false;
  public RelativeLayout vWebrtc,
      vIncomingCall,
      vCallManage,
      vCallManageLoading,
      vHeaderIncomingCall,
      vRemoteStreams;
  public LinearLayout vNavHeader,
      vWebViewAvatarTalkingLoading,
      vCallManageControls,
      vBtnTransfer,
      vBtnPark,
      vBtnVideo,
      vBtnSpeaker,
      vBtnMute,
      vBtnRecord,
      vBtnDTMF,
      vBtnHold;
  public WebRTCView vWebrtcVideo;
  public LinearLayout vScrollViewStreams;
  public ArrayMap<String, StreamData> arrayStreams = new ArrayMap();
  public String activeStreamId = "";
  public int localStreamId = 0;
  public String localStreamUrl = "";
  public ProgressBar videoLoading;
  public View vCardAvatar, vCardAvatarTalking, vTalkingPage, vRingingPage;
  public ImageView imgAvatar, imgAvatarTalking;
  public CircularProgressDrawable imgAvatarLoadingProgress;
  public WebView webViewAvatar, webViewAvatarTalking;
  public Button btnAnswer,
      btnReject,
      btnUnlock,
      btnTransfer,
      btnPark,
      btnVideo,
      btnSpeaker,
      btnMute,
      btnRecord,
      btnDtmf,
      btnHold,
      btnEndCall,
      btnBack,
      btnVideoItem,
      btnChat;
  public TextView txtCallerName,
      txtHeaderCallerName,
      txtIncomingCall,
      txtConnecting,
      txtTransferBtn,
      txtParkBtn,
      txtVideoBtn,
      txtSpeakerBtn,
      txtMuteBtn,
      txtRecordBtn,
      txtDtmfBtn,
      txtHoldBtn,
      txtCallIsOnHold,
      txtCallWeak,
      txtDurationCall,
      txtCallerNameHeader,
      txtConnectionStatus,
      txtCallerNumber,
      txtHeaderCallerNumber,
      txtDeclineBtn,
      txtAnswerBtn;
  // ring line under 'Incoming call' (boards app-android-ring-connecting / -ring-failed)
  public View vRingConn, progressRingConn, imgRingConnFailed;
  // board incoming-name-loading: grey bars in the name's place until the name is known
  public View vNameBars;
  // board call-video-held: initials + 'On hold: video paused' over the paused video
  public View vVideoHeld;
  public TextView txtVideoHeldInitials, txtVideoHeld;
  public TextView txtRingConn;
  // when the call went on hold, for 'On hold 0:42' (board call-hold)
  public long heldAt = 0;
  // board incoming-passed: the colleague who passed the call on, 'Passed on by …' in place of
  // 'Incoming call' while it rings (BrekekeUtils.setPassedBy)
  public String passedBy = "";
  // board incoming-full: the line's name (else number), a chip above the caller name
  public String line = "";
  public TextView txtLine;

  public Map<String, String> data;
  public String uuid,
      callerName,
      avatar,
      avatarSize,
      talkingAvatar,
      ringtone,
      username,
      tenant,
      host,
      port;
  public boolean destroyed = false,
      paused = false,
      answered = false,
      isLarge = false,
      isVideoCall = false,
      autoAnswer = false,
      isMuted = false;

  class StreamData {
    int id;
    String vId;
    String streamUrl;

    StreamData(int id, String vId, String streamUrl) {
      this.id = id;
      this.streamUrl = streamUrl;
      this.vId = vId;
    }
  }

  public JSONObject pbxConfig;
  public JSONObject callConfig;
  final int PERMISSIONS_REQUEST_CODE = 1222;

  String connMsg = "";
  boolean connFailure = false;

  boolean connWeak = false;

  public void updateConnectionStatus(String msg, boolean isFailure, boolean isCallWeak) {
    connMsg = msg;
    connFailure = isFailure;
    connWeak = isCallWeak;
    // boards app-android-ring-connecting / -ring-failed: while it rings, a quiet line under
    // 'Incoming call' (spinner, or red cloud + bold words), not the old coloured bar on top
    boolean ringing = vIncomingCall != null && vIncomingCall.getVisibility() == View.VISIBLE;
    if (vRingConn != null) {
      boolean show = ringing && !msg.equals("");
      vRingConn.setVisibility(show ? View.VISIBLE : View.GONE);
      if (show) {
        txtRingConn.setText(msg);
        progressRingConn.setVisibility(isFailure ? View.GONE : View.VISIBLE);
        imgRingConnFailed.setVisibility(isFailure ? View.VISIBLE : View.GONE);
        txtRingConn.setTextColor(getColor(isFailure ? R.color.call_text : R.color.call_text3));
        txtRingConn.setTypeface(designFont(isFailure));
      }
    }
    // board call-weak: in an answered call the Reconnecting line stands in for the bar on top
    boolean weak = answered && isCallWeak;
    txtCallWeak.setVisibility(weak ? View.VISIBLE : View.GONE);
    if (weak || msg.equals("") || ringing) {
      txtConnectionStatus.setVisibility(View.GONE);
      return;
    }
    txtConnectionStatus.setVisibility(View.VISIBLE);
    txtConnectionStatus.setText(msg);
    if (isFailure) {
      txtConnectionStatus.setBackgroundColor(getColor(R.color.toast_error));
    } else {
      txtConnectionStatus.setBackgroundColor(getColor(R.color.toast_warning));
    }
  }

  // ==========================================================================
  // activity lifecycles
  @Override
  protected void onCreate(@Nullable Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    Bundle b = getIntent().getExtras();
    if (b == null) {
      b = savedInstanceState;
    }
    if (b == null) {
      error("onCreate", "bundle=null");
      forceFinish();
      return;
    }
    data = (Map<String, String>) b.getSerializable("data");
    if (data == null) {
      error("onCreate", "data=null");
      forceFinish();
      return;
    }
    timer = new Timer();
    uuid = data.get("callkeepUuid");
    callerName = PN.callerName(data);
    avatar = PN.avatar(data);
    avatarSize = PN.avatarSize(data);
    ringtone = PN.ringtone(data);
    username = PN.username(data);
    tenant = PN.tenant(data);
    host = PN.host(data);
    port = PN.port(data);
    autoAnswer = BrekekeUtils.toBoolean(PN.autoAnswer(data));
    if (autoAnswer && BrekekeUtils.hasOtherAnsweredCall(uuid)) {
      debug("onCreate skip auto answer: another call is up");
      autoAnswer = false;
    }
    if (Account.isSignedIn(data)) {
      pbxConfig = BrekekeUtils.pbxConfig;
    }

    if ("rejectCall".equals(BrekekeUtils.userActions.get(uuid))) {
      debug("onCreate rejectCall");
      forceFinish();
      RNCallKeepModule.staticEndCall(uuid, this);
      return;
    }
    // just to make sure we'll use interval here
    BrekekeUtils.intervalCheckRejectCall(uuid);

    getWindow()
        .addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);

    setContentView(R.layout.incoming_call_activity);
    // white status bar with dark icons, like the white call page (boards incoming-full, call-talk)
    getWindow().setStatusBarColor(getColor(R.color.call_bg));
    getWindow()
        .getDecorView()
        .setSystemUiVisibility(
            getWindow().getDecorView().getSystemUiVisibility()
                | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
    BrekekeUtils.activities.add(this);
    if (!autoAnswer) {
      Ringtone.play(ringtone, username, tenant, host, port);
    }

    vToast = (LinearLayout) findViewById(R.id.toast_container);

    imgAvatarLoadingProgress = new CircularProgressDrawable(this);
    imgAvatarLoadingProgress.setColorSchemeColors(R.color.black, R.color.black, R.color.black);
    imgAvatarLoadingProgress.setCenterRadius(30f);
    imgAvatarLoadingProgress.setStrokeWidth(5f);
    imgAvatarLoadingProgress.start();

    vNavHeader = (LinearLayout) findViewById(R.id.view_nav_header);
    vHeaderIncomingCall = (RelativeLayout) findViewById(R.id.header_incoming);
    vWebrtc = (RelativeLayout) findViewById(R.id.view_webrtc);
    vIncomingCall = (RelativeLayout) findViewById(R.id.view_incoming_call);
    vCallManage = (RelativeLayout) findViewById(R.id.view_call_manage);
    vCallManageLoading = (RelativeLayout) findViewById(R.id.view_call_manage_loading);
    vCallManageControls = (LinearLayout) findViewById(R.id.view_call_manage_controls);
    vCardAvatarTalking = (View) findViewById(R.id.card_avatar_talking);
    vCardAvatar = (View) findViewById(R.id.card_avatar);
    videoLoading = (ProgressBar) findViewById(R.id.video_loading);
    vWebViewAvatarLoading = findViewById(R.id.rl_webview_loading);
    vWebViewAvatarFailed = findViewById(R.id.ll_webview_failed);
    ((TextView) findViewById(R.id.txt_webview_loading)).setText(L.pageLoading());
    ((TextView) findViewById(R.id.txt_webview_failed_title)).setText(L.pageFailedTitle());
    vWebViewAvatarTalkingLoading = (LinearLayout) findViewById(R.id.rl_taking_loading);
    vTalkingFailed = findViewById(R.id.ll_talking_failed);
    vTalkingPage = findViewById(R.id.ll_talking_page);
    vRingingPage = findViewById(R.id.ll_ringing_page);
    ((TextView) findViewById(R.id.txt_talking_failed_title)).setText(L.pageFailedTitle());
    TextView btnTalkingRetry = (TextView) findViewById(R.id.btn_talking_retry);
    btnTalkingRetry.setText(L.tryAgain());
    btnTalkingRetry.setOnClickListener(v -> retryTalkingPage());
    vCallManage.setOnClickListener(this);
    vScrollViewStreams = (LinearLayout) findViewById((R.id.scroll_view_streams));
    vRemoteStreams = (RelativeLayout) findViewById(R.id.view_remote_streams);

    vBtnTransfer = (LinearLayout) findViewById(R.id.ln_btn_transfer);
    vBtnPark = (LinearLayout) findViewById(R.id.ln_btn_park);
    vBtnVideo = (LinearLayout) findViewById(R.id.ln_btn_video);
    vBtnSpeaker = (LinearLayout) findViewById(R.id.ln_btn_speaker);
    vBtnMute = (LinearLayout) findViewById(R.id.ln_btn_mute);
    vBtnRecord = (LinearLayout) findViewById(R.id.ln_btn_record);
    vBtnDTMF = (LinearLayout) findViewById(R.id.ln_btn_dtmf);
    vBtnHold = (LinearLayout) findViewById(R.id.ln_btn_hold);

    webViewAvatar = (WebView) findViewById(R.id.avatar_html);
    webViewAvatar.setBackgroundColor(Color.WHITE);
    webViewAvatar.getSettings().setBuiltInZoomControls(false);
    webViewAvatar.getSettings().setSupportZoom(true);
    webViewAvatar.getSettings().setJavaScriptCanOpenWindowsAutomatically(true);
    webViewAvatar.getSettings().setJavaScriptEnabled(true);
    webViewAvatar.getSettings().setAllowFileAccess(true);
    webViewAvatar.getSettings().setDomStorageEnabled(true);
    attachWebviewConsoleForward(webViewAvatar);

    webViewAvatarTalking = (WebView) findViewById(R.id.avatar_talking_html);
    webViewAvatarTalking.setBackgroundColor(Color.WHITE);
    webViewAvatarTalking.getSettings().setBuiltInZoomControls(false);
    webViewAvatarTalking.getSettings().setSupportZoom(true);
    webViewAvatarTalking.getSettings().setJavaScriptCanOpenWindowsAutomatically(true);
    webViewAvatarTalking.getSettings().setAllowFileAccess(true);
    webViewAvatarTalking.getSettings().setDomStorageEnabled(true);
    webViewAvatarTalking.getSettings().setJavaScriptEnabled(true);
    attachWebviewConsoleForward(webViewAvatarTalking);
    if (BrekekeUtils.isUserAgentConfig()) {
      webViewAvatar.getSettings().setUserAgentString(BrekekeUtils.userAgentConfig);
      webViewAvatarTalking.getSettings().setUserAgentString(BrekekeUtils.userAgentConfig);
    }
    imgAvatar = (ImageView) findViewById(R.id.avatar);
    imgAvatarTalking = (ImageView) findViewById(R.id.avatar_talking);
    btnAnswer = (Button) findViewById(R.id.btn_answer);
    btnReject = (Button) findViewById(R.id.btn_reject);
    btnUnlock = (Button) findViewById(R.id.btn_unlock);
    btnTransfer = (Button) findViewById(R.id.btn_transfer);
    btnPark = (Button) findViewById(R.id.btn_park);
    btnVideo = (Button) findViewById(R.id.btn_video);
    btnSpeaker = (Button) findViewById(R.id.btn_speaker);
    btnMute = (Button) findViewById(R.id.btn_mute);
    btnRecord = (Button) findViewById(R.id.btn_record);
    btnDtmf = (Button) findViewById(R.id.btn_dtmf);
    btnHold = (Button) findViewById(R.id.btn_hold);
    btnEndCall = (Button) findViewById(R.id.btn_end_call);
    btnBack = (Button) findViewById(R.id.btn_back);
    btnChat = (Button) findViewById(R.id.btn_chat);
    btnChat.setVisibility(View.GONE); // default disable until call connected

    btnBack.setOnClickListener(this);
    btnAnswer.setOnClickListener(this);
    btnReject.setOnClickListener(this);
    btnUnlock.setOnClickListener(this);
    btnTransfer.setOnClickListener(this);
    btnPark.setOnClickListener(this);
    btnVideo.setOnClickListener(this);
    btnSpeaker.setOnClickListener(this);
    btnMute.setOnClickListener(this);
    btnRecord.setOnClickListener(this);
    btnDtmf.setOnClickListener(this);
    btnHold.setOnClickListener(this);
    btnEndCall.setOnClickListener(this);
    btnChat.setOnClickListener(this);

    txtCallerName = (TextView) findViewById(R.id.txt_caller_name);
    txtLine = (TextView) findViewById(R.id.txt_line);
    txtHeaderCallerName = (TextView) findViewById(R.id.txt_header_caller_name);
    txtIncomingCall = (TextView) findViewById(R.id.txt_incoming_call);
    txtConnecting = (TextView) findViewById(R.id.txt_connecting);
    txtTransferBtn = (TextView) findViewById(R.id.txt_transfer_btn);
    txtParkBtn = (TextView) findViewById(R.id.txt_park_btn);
    txtVideoBtn = (TextView) findViewById(R.id.txt_video_btn);
    txtSpeakerBtn = (TextView) findViewById(R.id.txt_speaker_btn);
    txtMuteBtn = (TextView) findViewById(R.id.txt_mute_btn);
    txtRecordBtn = (TextView) findViewById(R.id.txt_record_btn);
    txtDtmfBtn = (TextView) findViewById(R.id.txt_dtmf_btn);
    txtHoldBtn = (TextView) findViewById(R.id.txt_hold_btn);
    txtCallIsOnHold = (TextView) findViewById(R.id.txt_call_is_on_hold);
    txtCallWeak = (TextView) findViewById(R.id.txt_call_weak);
    txtDurationCall = (TextView) findViewById(R.id.txt_count_timer);
    txtCallerNameHeader = (TextView) findViewById(R.id.txt_caller_name_header);
    txtConnectionStatus = (TextView) findViewById(R.id.txt_conection_status);
    vRingConn = findViewById(R.id.view_ring_conn);
    txtRingConn = (TextView) findViewById(R.id.txt_ring_conn);
    progressRingConn = findViewById(R.id.progress_ring_conn);
    imgRingConnFailed = findViewById(R.id.img_ring_conn_failed);
    txtCallerNumber = (TextView) findViewById(R.id.txt_caller_number);
    txtHeaderCallerNumber = (TextView) findViewById(R.id.txt_header_caller_number);
    txtDeclineBtn = (TextView) findViewById(R.id.txt_decline_btn);
    txtAnswerBtn = (TextView) findViewById(R.id.txt_answer_btn);

    vNameBars = findViewById(R.id.view_name_bars);
    vVideoHeld = findViewById(R.id.view_video_held);
    txtVideoHeldInitials = (TextView) findViewById(R.id.txt_video_held_initials);
    txtVideoHeld = (TextView) findViewById(R.id.txt_video_held);

    showCallerName(PN.number(data));
    // board incoming-passed: js can send the caller and 'Passed on by' before this page exists
    BrekekeUtils.applyPending(uuid, this);
    txtConnectionStatus.setOnClickListener(this);
    vIncomingCall.getViewTreeObserver().addOnGlobalLayoutListener(this::fitRingCard);

    updateLabels();
    updateConnectionStatus(
        BrekekeUtils.lastConnMsg, BrekekeUtils.lastConnFailure, BrekekeUtils.lastCallWeak);
    if (autoAnswer) {
      handleClickAnswerCall();
    } else {
      updateHeader();
    }
    updateCallConfig();

    HorizontalScrollView h = findViewById(R.id.horizontal_scroll_view_streams);
    h.setHorizontalScrollBarEnabled(false);
    h.setOverScrollMode(View.OVER_SCROLL_NEVER);

    initLargeFont();
  }

  // ==========================================================================
  // A73: large font. configChanges has fontScale, so the call screen stays and
  // is redrawn here; a new activity would end the call

  private boolean largeFontApplied = false;
  private LinearLayout[] callCells;
  private int callColumns = 4;

  private void initLargeFont() {
    View root = findViewById(R.id.manager_call_layout);
    // the page scrolls over vCallManage: its empty places still take the tap
    findViewById(R.id.call_manager_layout).setOnClickListener(this);
    callCells =
        new LinearLayout[] {
          vBtnHold, vBtnRecord, vBtnMute, vBtnDTMF, vBtnSpeaker, vBtnPark, vBtnVideo, vBtnTransfer
        };
    // keep the order the layout draws them in
    int n = 0;
    for (int i = 0; i < vCallManageControls.getChildCount(); i++) {
      ViewGroup row = (ViewGroup) vCallManageControls.getChildAt(i);
      for (int j = 0; j < row.getChildCount(); j++) {
        callCells[n++] = (LinearLayout) row.getChildAt(j);
      }
    }
    LargeFont.remember(root);
    applyLargeFont();
    root.getViewTreeObserver().addOnGlobalLayoutListener(this::fitLargeFont);
  }

  @Override
  public void onConfigurationChanged(Configuration newConfig) {
    super.onConfigurationChanged(newConfig);
    applyLargeFont();
    findViewById(R.id.manager_call_layout).requestLayout();
  }

  private void applyLargeFont() {
    boolean large = LargeFont.large(this);
    if (!large && !largeFontApplied) {
      return;
    }
    largeFontApplied = large;
    applyLargeFont(findViewById(R.id.manager_call_layout), large);
    if (!large) {
      setCallColumns(4);
    }
  }

  private void applyLargeFont(View v, boolean large) {
    if (v instanceof TextView && v.getId() != R.id.txt_video_held_initials) {
      TextView t = (TextView) v;
      if (t.getTag(R.id.tag_sp) != null) {
        t.setTextSize(TypedValue.COMPLEX_UNIT_PX, LargeFont.fullPx(t, maxFontScale(t)));
        LargeFont.lines(t, large);
      }
    }
    if (v instanceof ViewGroup) {
      ViewGroup g = (ViewGroup) v;
      for (int i = 0; i < g.getChildCount(); i++) {
        applyLargeFont(g.getChildAt(i), large);
      }
    }
  }

  private float maxFontScale(TextView t) {
    if (t == txtDeclineBtn || t == txtAnswerBtn) {
      return LargeFont.BUTTON_MAX;
    }
    for (LinearLayout cell : callCells) {
      if (t.getParent() == cell) {
        return LargeFont.BUTTON_MAX;
      }
    }
    return 0;
  }

  // after each layout: a word wider than its place gets smaller, and the call
  // buttons go two in a row when a label's word does not fit four
  private void fitLargeFont() {
    if (!LargeFont.large(this)) {
      return;
    }
    fitWords(findViewById(R.id.manager_call_layout));
    int width =
        vCallManageControls.getWidth()
            - vCallManageControls.getPaddingLeft()
            - vCallManageControls.getPaddingRight();
    if (width <= 0) {
      return;
    }
    boolean two = LargeFont.scale(this) >= LargeFont.BUTTON_MAX;
    for (LinearLayout cell : callCells) {
      for (int i = 0; i < cell.getChildCount(); i++) {
        View c = cell.getChildAt(i);
        if (c instanceof TextView && c.getTag(R.id.tag_sp) != null && !(c instanceof Button)) {
          TextView t = (TextView) c;
          two |= LargeFont.longestWord(t, LargeFont.fullPx(t, LargeFont.BUTTON_MAX)) > width / 4;
        }
      }
    }
    setCallColumns(two ? 2 : 4);
  }

  private void fitWords(View v) {
    if (v.getVisibility() != View.VISIBLE) {
      return;
    }
    if (v instanceof TextView && v.getId() != R.id.txt_video_held_initials) {
      LargeFont.fit((TextView) v, maxFontScale((TextView) v));
      LargeFont.lines((TextView) v, true);
    }
    if (v instanceof ViewGroup) {
      ViewGroup g = (ViewGroup) v;
      for (int i = 0; i < g.getChildCount(); i++) {
        fitWords(g.getChildAt(i));
      }
    }
  }

  private void setCallColumns(int columns) {
    if (columns == callColumns || callCells == null) {
      return;
    }
    callColumns = columns;
    LinearLayout.LayoutParams first =
        (LinearLayout.LayoutParams) vCallManageControls.getChildAt(0).getLayoutParams();
    for (LinearLayout cell : callCells) {
      ((ViewGroup) cell.getParent()).removeView(cell);
    }
    vCallManageControls.removeAllViews();
    LinearLayout row = null;
    for (int i = 0; i < callCells.length; i++) {
      if (i % columns == 0) {
        row = new LinearLayout(this);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(first.width, first.height);
        lp.topMargin = i == 0 ? 0 : dp(22);
        vCallManageControls.addView(row, lp);
      }
      row.addView(callCells[i]);
    }
  }

  @Override
  protected void onNewIntent(Intent intent) {
    debug("onNewIntent");
    super.onNewIntent(intent);
  }

  @Override
  protected void onPause() {
    debug("onPause");
    paused = true;
    super.onPause();
  }

  private void updateSizeStreamItem(LinearLayout ln) {
    DisplayMetrics displayMetrics = new DisplayMetrics();
    getWindowManager().getDefaultDisplay().getMetrics(displayMetrics);
    float scale = getResources().getDisplayMetrics().density;
    int w = (int) ((displayMetrics.widthPixels / scale) / 3.5) - 16;
    int h = (int) Math.floor(182 * scale);
    if (ln != null) {
      LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams((int) (w * scale), h);
      lp.setMargins((int) (16 * scale), 0, 0, 0);
      ln.setClipChildren(true);
      ln.setClipToPadding(true);
      ln.setLayoutParams(lp);
    }
  }

  @Override
  protected void onResume() {
    super.onResume();
    debug("onResume answered=" + answered);
    Emitter.emit("onResume", "");
    if (!answered) {
      Ringtone.play(ringtone, username, tenant, host, port);
    } else {
      Emitter.emit("switchCall", uuid);
    }
    paused = false;
  }

  @Override
  protected void onDestroy() {
    debug("onDestroy");
    destroyAvatarWebView();
    destroyAvatarTalkingWebView();
    destroyed = true;
    try {
      timer.cancel();
      timerTask.cancel();
    } catch (Exception e) {
    }
    timerTask = null;
    timer = null;
    BrekekeUtils.onActivityDestroy(uuid);
    // a config change (dark mode, font size, split screen) only rebuilds the
    // screen: rejecting here dropped the ringing or answered call
    if (!isChangingConfigurations()) {
      onBtnRejectClick(null);
    }
    super.onDestroy();
  }

  public void openMainActivity() {
    Intent i = new Intent(this, MainActivity.class);
    if (BrekekeUtils.main != null) {
      i.setFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
    } else {
      i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_MULTIPLE_TASK);
    }
    startActivity(i);
  }

  public void onBackPressed() {
    debug("onBackPressed");
    Emitter.emit("onIncomingCallActivityBackPressed", "");
    openMainActivity();
  }

  public void setUserAgentConfig(String userAgent) {
    if (!userAgent.equals("")) {
      webViewAvatar.getSettings().setUserAgentString(userAgent);
      webViewAvatarTalking.getSettings().setUserAgentString(userAgent);
    }
    if (webViewAvatar.getVisibility() == View.VISIBLE
        && avatar != null
        && !BrekekeUtils.isImageUrl(avatar)) {
      webViewAvatar.loadUrl(avatar);
    }
  }

  public void updateEnableSwitchCall(boolean isEnabled) {
    if (!BrekekeUtils.isLocked() && btnUnlock.getVisibility() == View.VISIBLE) {
      btnUnlock.setEnabled(isEnabled);
    }
  }

  public void updateBtnRqStatus(String name, boolean isLoading) {
    switch (name) {
      case "record":
        vBtnRecord.setActivated(isLoading);
        break;
      case "hold":
        vBtnHold.setActivated(isLoading);
        break;
    }
  }

  public void updateCallConfig() {
    updateBtnDisabled("hangup", btnReject);
    // its label goes with it, and Answer moves to the middle (board incoming-no-decline)
    ((View) btnReject.getParent()).setVisibility(btnReject.getVisibility());
    updateBtnDisabled("hangup", btnEndCall);
    updateBtnDisabled("transfer", vBtnTransfer);
    updateBtnDisabled("park", vBtnPark);
    updateBtnDisabled("video", vBtnVideo);
    updateBtnDisabled("speaker", vBtnSpeaker);
    updateBtnDisabled("mute", vBtnMute);
    updateBtnDisabled("record", vBtnRecord);
    updateBtnDisabled("dtmf", vBtnDTMF);
    updateBtnDisabled("hold", vBtnHold);
  }

  private void updateBtnDisabled(String k, View v) {
    try {
      boolean disabled =
          callConfig != null && callConfig.has(k)
              ? callConfig.getString(k).equals("false")
              : (pbxConfig != null && pbxConfig.has(k) && pbxConfig.getString(k).equals("false"));
      // board call-hold / A50 (6): End call stays while held (End unholds, then hangs up);
      // every SIP update while held sent a config that hid it
      if ("hangup".equals(k) && isCallManageControlsHidden) {
        disabled = true;
      }
      v.setVisibility(disabled ? View.GONE : View.VISIBLE);
    } catch (Exception e) {
    }
  }

  public void destroyAvatarWebView() {
    try {
      webViewAvatar.getSettings().setJavaScriptEnabled(false);
      webViewAvatar.destroy();
    } catch (Exception e) {
      error("destroyAvatarWebView", e.getMessage());
    }
  }

  public void destroyAvatarTalkingWebView() {
    try {
      webViewAvatarTalking.getSettings().setJavaScriptEnabled(false);
      webViewAvatarTalking.destroy();
    } catch (Exception e) {
      error("destroyAvatarTalkingWebView", e.getMessage());
    }
  }

  // the head of a page card's wait / failed block; none on the small round avatar
  private void showPageHead(View block, String url, boolean show) {
    View head = block.findViewById(R.id.page_head);
    head.setVisibility(show ? View.VISIBLE : View.GONE);
    // the boards draw the line only over a page that opened
    head.findViewById(R.id.page_head_line)
        .setVisibility(block == vRingingPage ? View.VISIBLE : View.GONE);
    String host = Uri.parse(url == null ? "" : url).getHost();
    String name = TextUtils.isEmpty(host) ? url : host;
    ((TextView) head.findViewById(R.id.txt_page_head_title)).setText(name);
    TextView line = (TextView) head.findViewById(R.id.txt_page_head_host);
    line.setText(name);
    android.graphics.drawable.Drawable lock = getDrawable(R.drawable.ic_lock_row).mutate();
    lock.setTint(getColor(R.color.call_text3));
    lock.setBounds(0, 0, dp(14), dp(14));
    boolean secure = url != null && url.toLowerCase().startsWith("https:");
    line.setCompoundDrawablesRelative(secure ? lock : null, null, null, null);
  }

  // board call-page: the page's own title on the card; the site's name until it is known
  // (a page with no title gives its address)
  private void showPageTitle(View page, String url, String title) {
    if (TextUtils.isEmpty(title) || (url != null && url.contains(title))) {
      return;
    }
    ((TextView) page.findViewById(R.id.txt_page_head_title)).setText(title);
  }

  public void showAvatarPageFailed() {
    String host = Uri.parse(avatar).getHost();
    ((TextView) findViewById(R.id.txt_webview_failed_sub))
        .setText(L.ringPageFailed(TextUtils.isEmpty(host) ? avatar : host));
    vWebViewAvatarLoading.setVisibility(View.GONE);
    vWebViewAvatarFailed.setVisibility(View.VISIBLE);
  }

  // board call-page-failed: our words + Try again over the talking card, not the web view's
  // error page or an endless spinner
  public void showTalkingPageFailed() {
    talkingPageFailed = true;
    showPageHead(vTalkingFailed, talkingAvatar, true);
    String host = Uri.parse(talkingAvatar).getHost();
    ((TextView) findViewById(R.id.txt_talking_failed_sub))
        .setText(L.talkingPageFailed(TextUtils.isEmpty(host) ? talkingAvatar : host));
    vWebViewAvatarTalkingLoading.setVisibility(View.GONE);
    vTalkingFailed.setVisibility(View.VISIBLE);
    // let the next call update try the load again too
    avatarTalkingUrlLoading = "";
  }

  public void retryTalkingPage() {
    if (talkingAvatar == null || talkingAvatar.isEmpty()) {
      return;
    }
    talkingPageFailed = false;
    vTalkingFailed.setVisibility(View.GONE);
    isAvatarTalkingLoaded = false;
    avatarTalkingUrlLoading = talkingAvatar;
    showPageHead(vTalkingPage, talkingAvatar, isLarge);
    webViewAvatarTalking.loadUrl(talkingAvatar);
  }

  // a large page card must leave the words above the ring buttons in view: with the line name and
  // the connection line they went under Decline and Answer
  private void fitRingCard() {
    int h = vCardAvatar.getLayoutParams().height;
    if (answered
        || vCardAvatar.getVisibility() != View.VISIBLE
        || !"large".equalsIgnoreCase(avatarSize)
        || h <= 0
        || vIncomingCall.getVisibility() != View.VISIBLE) {
      return;
    }
    float dp = getResources().getDisplayMetrics().density;
    View last = vRingConn.getVisibility() == View.VISIBLE ? vRingConn : txtIncomingCall;
    int[] a = new int[2], b = new int[2];
    last.getLocationInWindow(a);
    vIncomingCall.getLocationInWindow(b);
    int over = a[1] + last.getHeight() + (int) (8 * dp) - b[1];
    int fit = Math.max((int) (96 * dp), h - over);
    if (over > 0 && fit < h) {
      vCardAvatar.getLayoutParams().height = fit;
      vCardAvatar.requestLayout();
    }
  }

  public void updateHeader() {
    if ("large".equalsIgnoreCase(avatarSize)) {
      DisplayMetrics displayMetrics = new DisplayMetrics();
      getWindowManager().getDefaultDisplay().getMetrics(displayMetrics);
      float dp = displayMetrics.density;
      int height = (int) (displayMetrics.heightPixels * 4 / 10);
      // board incoming-page: the page is a card across the screen, 16dp from each side
      // board .cpage: a company page card is its head and 11rem of page, with a 1dp edge
      boolean page = !TextUtils.isEmpty(avatar) && !BrekekeUtils.isImageUrl(avatar);
      vCardAvatar.getLayoutParams().height = page ? (int) (233 * dp) : height;
      vCardAvatar.setForeground(page ? getDrawable(R.drawable.fg_page_card) : null);
      vCardAvatar.getLayoutParams().width = displayMetrics.widthPixels - (int) (32 * dp);
      ((ViewGroup.MarginLayoutParams) vCardAvatar.getLayoutParams()).topMargin = (int) (8 * dp);
      ((CardView) vCardAvatar).setRadius(12 * dp);
      ((CardView) vCardAvatar).setCardBackgroundColor(Color.WHITE);
      LargeFont.setSp(txtCallerName, 24);
      setNameLineHeight(30);
    }
    // handle avatar for incomming call
    // no photo and no page: no card. A 0 height would mean 'fit the content' here, a grey shape
    boolean noCard = TextUtils.isEmpty(avatar);
    ConstraintLayout.LayoutParams name =
        (ConstraintLayout.LayoutParams) txtCallerName.getLayoutParams();
    // with no line chip: 32dp under the status bar, or 16dp under the card (less the line box)
    name.goneTopMargin =
        (int) ((noCard ? 29 : 13) * getResources().getDisplayMetrics().density);
    txtCallerName.setLayoutParams(name);
    if (noCard) {
      vCardAvatar.setVisibility(View.GONE);
      return;
    }
    vCardAvatar.setVisibility(View.VISIBLE);
    if (!BrekekeUtils.isImageUrl(avatar)) {
      webViewAvatar.setVisibility(View.VISIBLE);
      imgAvatar.setVisibility(View.GONE);
      vWebViewAvatarLoading.setVisibility(View.VISIBLE);
      vWebViewAvatarFailed.setVisibility(View.GONE);
      boolean large = "large".equalsIgnoreCase(avatarSize);
      vRingingPage.setVisibility(View.VISIBLE);
      showPageHead(vRingingPage, avatar, large);
      showPageHead(vWebViewAvatarLoading, avatar, large);
      showPageHead(vWebViewAvatarFailed, avatar, large);
      webViewAvatar.setWebViewClient(
          new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
              super.onPageStarted(view, url, favicon);
              if (webviewLogEnabled()) {
                view.evaluateJavascript(webviewConsoleForwardJs, null);
              }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
              super.onPageFinished(view, url);
              vWebViewAvatarLoading.setVisibility(View.GONE);
            }

            // board incoming-page-failed: our words over the card, not the web view's error page
            @Override
            public void onReceivedError(
                WebView view, WebResourceRequest request, WebResourceError error) {
              super.onReceivedError(view, request, error);
              if (request.isForMainFrame()) {
                showAvatarPageFailed();
              }
            }

            @Override
            public void onReceivedHttpError(
                WebView view, WebResourceRequest request, WebResourceResponse response) {
              super.onReceivedHttpError(view, request, response);
              if (request.isForMainFrame()) {
                showAvatarPageFailed();
              }
            }
          });
      if (BrekekeUtils.userAgentConfig != null) {
        // TODO:
        // webViewAvatar: BrekekeUtils.userAgentConfig != null
        // webViewAvatarTalking: !isAvatarTalkingLoaded
        webViewAvatar.loadUrl(avatar);
      }
    } else {
      vRingingPage.setVisibility(View.GONE);
      webViewAvatar.setVisibility(View.GONE);
      imgAvatar.setVisibility(View.VISIBLE);
      Glide.with(this)
          .load(avatar)
          .diskCacheStrategy(DiskCacheStrategy.NONE)
          .skipMemoryCache(true)
          .placeholder(imgAvatarLoadingProgress)
          // board call-photo-failed: the initials, like a person with no photo
          .error(Initials.drawable(this, callerName))
          .centerCrop()
          .into(imgAvatar);
    }
  }

  // the board's line boxes (font size x 1.25); older Android keeps the font's own spacing
  private void setNameLineHeight(int sp) {
    if (Build.VERSION.SDK_INT >= 28) {
      txtCallerName.setLineHeight(
          (int)
              TypedValue.applyDimension(
                  TypedValue.COMPLEX_UNIT_SP, sp * 1.25f, getResources().getDisplayMetrics()));
    }
  }

  // board incoming-name-loading: a push without the caller name shows grey bars in the name's
  // place (the page still says 'Incoming call'), not a caller named 'Loading...'
  public void showCallerName(String number) {
    var known = !TextUtils.isEmpty(callerName);
    var shown = known ? callerName : !TextUtils.isEmpty(number) ? number : L.incomingCall();
    txtCallerName.setText(known ? callerName : " ");
    txtCallerName.setVisibility(known ? View.VISIBLE : View.INVISIBLE);
    vNameBars.setVisibility(known ? View.GONE : View.VISIBLE);
    txtHeaderCallerName.setText(shown);
    txtCallerNameHeader.setText(shown);
    // number under the name, only when the name is not the number itself
    var showNumber = known && !TextUtils.isEmpty(number) && !number.equals(callerName);
    txtCallerNumber.setText(showNumber ? number : "");
    txtCallerNumber.setVisibility(showNumber ? View.VISIBLE : View.GONE);
    txtHeaderCallerNumber.setText(showNumber ? number : "");
    txtHeaderCallerNumber.setVisibility(showNumber ? View.VISIBLE : View.GONE);
    txtVideoHeldInitials.setText(Initials.of(callerName));
  }

  // the js call knows the caller now (BrekekeUtils.setCallerName)
  public void setCallerName(String name, String num) {
    if (TextUtils.isEmpty(name) || name.equals(callerName) || txtCallerName == null) {
      return;
    }
    // only the number: keep a name the push already gave
    if (name.equals(num) && !TextUtils.isEmpty(callerName)) {
      return;
    }
    callerName = name;
    showCallerName(num);
  }

  public void setLine(String s) {
    line = s == null ? "" : s;
    showLine();
  }

  // hidden with no line, on a passed-on call ('Passed on by' says it) and once answered
  private void showLine() {
    if (txtLine == null) {
      return;
    }
    txtLine.setText(line);
    boolean hide = TextUtils.isEmpty(line) || !TextUtils.isEmpty(passedBy) || answered;
    txtLine.setVisibility(hide ? View.GONE : View.VISIBLE);
  }

  public void setPassedBy(String by) {
    passedBy = by == null ? "" : by;
    showLine();
    showIncomingLine();
  }

  private void showIncomingLine() {
    if (txtIncomingCall == null) {
      return;
    }
    if (TextUtils.isEmpty(passedBy)) {
      txtIncomingCall.setText(L.incomingCall());
      txtIncomingCall.setCompoundDrawablesRelativeWithIntrinsicBounds(0, 0, 0, 0);
      return;
    }
    txtIncomingCall.setText(L.passedOnBy(passedBy));
    var icon = getResources().getDrawable(R.drawable.ic_transfer, getTheme()).mutate();
    var px = Math.round(16 * getResources().getDisplayMetrics().density);
    icon.setBounds(0, 0, px, px);
    icon.setTint(getResources().getColor(R.color.call_text2, getTheme()));
    txtIncomingCall.setCompoundDrawablesRelative(icon, null, null, null);
    txtIncomingCall.setCompoundDrawablePadding(Math.round(6 * getResources().getDisplayMetrics().density));
  }

  public void updateLabels() {
    updateBtnUnlockLabel();
    txtVideoHeld.setText(L.videoHeld());
    showIncomingLine();
    txtDeclineBtn.setText(L.decline());
    txtConnecting.setText(L.connecting());
    txtTransferBtn.setText(L.transfer());
    txtParkBtn.setText(L.park());
    txtVideoBtn.setText(L.video());
    txtSpeakerBtn.setText(L.speaker());
    updateMuteBtnLabel();
    txtRecordBtn.setText(L.record());
    txtDtmfBtn.setText(L.dtmf());
    updateBtnHoldLabel();
    txtCallIsOnHold.setText(L.callIsOnHold());
    txtCallWeak.setText(L.callReconnecting());
  }

  public void updateBtnUnlockLabel() {
    // board incoming-android-waiting: answering while another call is up holds that call
    // (callStore updateBackgroundCalls), so the green button says so
    txtAnswerBtn.setText(otherCallUp() ? L.holdAndAnswer() : L.answer());
    int n =
        BrekekeUtils.jsCallsSize > BrekekeUtils.activitiesSize
            ? BrekekeUtils.jsCallsSize
            : BrekekeUtils.activitiesSize;
    if (!BrekekeUtils.isLocked() && n < 2) {
      btnUnlock.setVisibility(View.GONE);
    } else {
      btnUnlock.setVisibility(View.VISIBLE);
    }
    // boards call-android-bg / call-android-locked: icon, bold title, grey hint, chevron
    boolean bg = n > 1;
    String title = bg ? L.nOtherCalls(n - 1) : L.unlock();
    String hint = bg ? L.seeAllCalls() : L.unlockHint();
    SpannableStringBuilder t = new SpannableStringBuilder(title + "\n" + hint);
    // StyleSpan(BOLD) drew regular on the Samsung; the bold file is what
    // the bold 'Resume' label gets too
    t.setSpan(
        new MetricAffectingSpan() {
          @Override
          public void updateDrawState(TextPaint p) {
            p.setTypeface(designFont(true));
          }

          @Override
          public void updateMeasureState(TextPaint p) {
            p.setTypeface(designFont(true));
          }
        },
        0,
        title.length(),
        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    t.setSpan(
        new ForegroundColorSpan(getColor(R.color.call_text3)),
        title.length() + 1,
        t.length(),
        Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    t.setSpan(
        new RelativeSizeSpan(0.875f), title.length() + 1, t.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    // the Button's own font is sans-serif-medium; the hint stays regular like the board
    btnUnlock.setTypeface(designFont(false));
    btnUnlock.setText(t);
    btnUnlock.setCompoundDrawablesRelativeWithIntrinsicBounds(
        bg ? R.drawable.ic_pause_row : R.drawable.ic_lock_row, 0, R.drawable.ic_chevron_right, 0);
    fitCallCard();
  }

  // board call-talk: the small round photo is 96dp, 11dp into the bar with the back arrow, the name
  // 12dp under it; the buttons keep the places they have with no photo. A short screen gives a
  // smaller photo, and the row of the other call needs its room too: Hold and Transfer stay free
  private void fitCallCard() {
    if (talkingAvatar == null || talkingAvatar.isEmpty() || isLarge) {
      vCardAvatarTalking.setTranslationY(0);
      findViewById(R.id.view_time).setTranslationY(0);
      return;
    }
    boolean compact = getResources().getConfiguration().screenHeightDp < 700;
    boolean row = btnUnlock.getVisibility() == View.VISIBLE;
    int size = dp(!compact ? 96 : row ? 40 : 72);
    var card = (ConstraintLayout.LayoutParams) vCardAvatarTalking.getLayoutParams();
    card.width = size;
    card.height = size;
    card.topMargin = 0;
    card.bottomToTop = ConstraintLayout.LayoutParams.UNSET;
    vCardAvatarTalking.setLayoutParams(card);
    ((CardView) vCardAvatarTalking).setRadius(size / 2f);
    View time = findViewById(R.id.view_time);
    var name = (ConstraintLayout.LayoutParams) time.getLayoutParams();
    name.topToBottom = R.id.card_avatar_talking;
    name.topMargin = dp(12);
    name.bottomToTop = ConstraintLayout.LayoutParams.UNSET;
    time.setLayoutParams(name);
    var number = (ViewGroup.MarginLayoutParams) txtHeaderCallerNumber.getLayoutParams();
    number.topMargin = dp(2);
    txtHeaderCallerNumber.setLayoutParams(number);
    var unlock = (ConstraintLayout.LayoutParams) btnUnlock.getLayoutParams();
    unlock.topToBottom = ConstraintLayout.LayoutParams.UNSET;
    unlock.bottomMargin = dp(12);
    btnUnlock.setLayoutParams(unlock);
    setBottomMargin(R.id.view_call_manage_controls, dp(compact ? 10 : 33));
    setBottomMargin(R.id.view_button_end, dp(compact ? 10 : 16));
    vCardAvatarTalking.setTranslationY(-dp(11));
    time.setTranslationY(-dp(11));
    // the photo goes over the edge of its own box, into the bar
    for (var v = vCardAvatarTalking.getParent();
        v instanceof ViewGroup && v != vNavHeader.getParent();
        v = v.getParent()) {
      ((ViewGroup) v).setClipChildren(false);
    }
    ((ViewGroup) vNavHeader.getParent()).setClipChildren(false);
  }

  private void setBottomMargin(int id, int margin) {
    View v = findViewById(id);
    var p = (ViewGroup.MarginLayoutParams) v.getLayoutParams();
    p.bottomMargin = margin;
    v.setLayoutParams(p);
  }

  public void updateMuteBtnLabel() {
    // board call-talk keeps the word 'Mute'; the teal button shows it is on
    txtMuteBtn.setText(L.mute());
    labelLit(txtMuteBtn, btnMute.isSelected());
  }

  // board call-lit: the word under a lit button is bold and dark
  private void labelLit(TextView t, boolean lit) {
    t.setTypeface(designFont(lit));
    t.setTextColor(
        getColor(isShowingVideo() ? R.color.white : lit ? R.color.call_text : R.color.call_text2));
  }

  // another call is talking: an answered js call (also one answered in the app, with no ring
  // page), an answered ring page, or a js call with no ring page (outgoing)
  private boolean otherCallUp() {
    if (answered) {
      return false;
    }
    if (BrekekeUtils.jsAnsweredSize > 0) {
      return true;
    }
    if (BrekekeUtils.jsCallsSize > BrekekeUtils.activitiesSize) {
      return true;
    }
    for (var a : BrekekeUtils.activities) {
      if (a != this && a.answered) {
        return true;
      }
    }
    return false;
  }

  public void updateBtnHoldLabel() {
    boolean h = btnHold.isSelected();
    txtHoldBtn.setText(h ? L.unhold() : L.hold());
    // board call-hold: 'Resume' in bold dark text under the teal button
    txtHoldBtn.setTypeface(designFont(h));
    txtHoldBtn.setTextColor(getColor(isShowingVideo() ? R.color.white : h ? R.color.call_text : R.color.call_text2));
  }

  // vWebrtc
  public void initWebrtcVideo() {
    if (vWebrtcVideo != null) {
      return;
    }
    var ctx = Ctx.rn();
    if (ctx == null) {
      return;
    }
    vWebrtcVideo = new WebRTCView(ctx);
    vWebrtcVideo.setLayoutParams(
        new RelativeLayout.LayoutParams(
            RelativeLayout.LayoutParams.MATCH_PARENT, RelativeLayout.LayoutParams.MATCH_PARENT));
    vWebrtcVideo.setObjectFit("cover");
    vWebrtcVideo.setZOrder(0);
    vWebrtc.addView(vWebrtcVideo);
    vWebrtc.setVisibility(View.VISIBLE);
    updateTextColorsForVideo();
  }

  public void updateDisplayVideo(boolean isVideoCall) {
    if (isVideoCall) {
      videoLoading.setVisibility(View.GONE);
      vWebrtc.removeView(vWebrtcVideo);
      vWebrtcVideo = null;
      updateVideoHeld();
    } else {
      vWebrtc.removeView(vWebrtcVideo);
      vWebrtc.setVisibility(View.GONE);
      updateTextColorsForVideo();
      videoLoading.setVisibility(View.GONE);
      vCardAvatarTalking.setVisibility(View.VISIBLE);
      showCallManageControls();
      updateVideoHeld();
    }
  }

  public void setRemoteVideoStreamUrl(String url) {
    if (url == null || url.isEmpty()) {
      if (vWebrtcVideo == null) {
        return;
      }
      updateDisplayVideo(isVideoCall);
    } else {
      if (vWebrtcVideo == null || vWebrtc.getVisibility() == View.GONE) {
        initWebrtcVideo();
      }
      vCardAvatarTalking.setVisibility(View.GONE);
      vWebrtcVideo.setStreamURL(url);
      updateVideoHeld();
      disableAvatarTalking();
      if (!hasManuallyToggledCallManageControls) {
        hideCallManageControls();
      }
    }
  }

  private WebRTCView createNewRTCView(String streamUrl) {
    var ctx = Ctx.rn();
    if (ctx == null) {
      return null;
    }
    WebRTCView rtcView = new WebRTCView(ctx);
    rtcView.setZOrder(1);
    rtcView.setObjectFit("cover");
    rtcView.setStreamURL(streamUrl);
    LinearLayout.LayoutParams lp =
        new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.MATCH_PARENT);
    rtcView.setLayoutParams(lp);
    return rtcView;
  }

  private Drawable getDrawableFromResources(int id) {
    Resources res = getResources();
    Drawable drawable = ResourcesCompat.getDrawable(res, id, null);
    return drawable;
  }

  private void updateBgForStream(LinearLayout ln, boolean isActive) {
    Drawable drawable =
        getDrawableFromResources(
            isActive ? R.drawable.bg_stream_video_active : R.drawable.bg_stream_video);
    ln.setBackground(drawable);
    int density = (int) getResources().getDisplayMetrics().density;
    int p;
    if (isActive) {
      p = density * 5;
    } else {
      p = density * 3;
    }
    ln.setPadding(p, p, p, p);
  }

  private LinearLayout createStreamItem(String streamUrl, boolean isActive) {
    LinearLayout ln = new LinearLayout(this);
    updateBgForStream(ln, isActive);
    updateSizeStreamItem(ln);
    WebRTCView rtcView = createNewRTCView(streamUrl);
    ln.addView(rtcView);
    ln.setClipToPadding(true);
    ln.setClipChildren(true);
    return ln;
  }

  private LinearLayout createStreamItemRelative(String streamUrl) {
    LinearLayout ln = new LinearLayout(this);
    RelativeLayout rl = new RelativeLayout(this);
    rl.setLayoutParams(
        new RelativeLayout.LayoutParams(
            RelativeLayout.LayoutParams.MATCH_PARENT, RelativeLayout.LayoutParams.MATCH_PARENT));
    ln.addView(rl);
    updateSizeStreamItem(ln);
    updateBgForStream(ln, false);
    WebRTCView rtcView = createNewRTCView(streamUrl);
    rl.addView(rtcView);
    rl.setGravity(Gravity.BOTTOM);
    return ln;
  }

  public void setRemoteStreams(ReadableArray streams) {
    for (var i = 0; i < streams.size(); i++) {
      var streamItem = streams.getMap(i);
      var streamUrl = streamItem.getString("streamUrl");
      var v = createStreamItem(streamUrl, false);
      vScrollViewStreams.addView(v);
    }
    vRemoteStreams.setVisibility(streams.size() == 0 ? View.GONE : View.VISIBLE);
  }

  public void addStreamToView(ReadableMap stream) {
    var vId = stream.getString("vId");
    var streamUrl = stream.getString("streamUrl");

    if (vId != "") {
      var isExist = arrayStreams.containsKey(vId);
      if (!isExist) {
        var id = View.generateViewId();
        var sData = new StreamData(id, vId, streamUrl);
        arrayStreams.put(vId, sData);
        var v = createStreamItem(streamUrl, false);
        v.setId(id);
        v.setTag(vId);
        v.setOnClickListener(
            new View.OnClickListener() {
              @Override
              public void onClick(View v) {
                var ll = (LinearLayout) v;
                var tag = (String) ll.getTag();
                var sDNew = arrayStreams.get(tag);
                if (activeStreamId == "") {
                  updateBgForStream(ll, true);
                  updateStreamActive(sDNew.vId, sDNew.streamUrl);
                } else {
                  var sD = arrayStreams.get(activeStreamId);
                  var l = (LinearLayout) findViewById(sD.id);
                  updateBgForStream(l, false);
                  updateBgForStream(ll, true);
                  if (ll.getChildAt(0) != null) {
                    updateStreamActive(sDNew.vId, sDNew.streamUrl);
                  } else {
                    updateStreamActive(sDNew.vId, "");
                  }
                }
              }
            });
        vScrollViewStreams.addView(v);
        v.setVisibility(View.GONE);
      }
    }
    if (arrayStreams.size() > 0 && localStreamId != 0) {
      vRemoteStreams.setVisibility(View.VISIBLE);
      if (activeStreamId == "") {
        StreamData s = arrayStreams.valueAt(0);
        updateStreamActive(s.vId, s.streamUrl);
        LinearLayout l = findViewById(s.id);
        updateBgForStream((LinearLayout) l, true);
      }
    }
    if (arrayStreams.size() > 1) {
      arrayStreams.forEach(
          (k, v) -> {
            LinearLayout l = findViewById(v.id);
            if (l != null) {
              l.setVisibility(View.VISIBLE);
            }
          });
    }
  }

  public void removeStreamFromView(String vId) {
    boolean isExist = arrayStreams.containsKey(vId);
    if (isExist) {
      StreamData d = arrayStreams.get(vId);
      LinearLayout l = findViewById(d.id);
      if (l != null) {
        arrayStreams.remove(vId);
        if (activeStreamId.equals(vId)) {
          if (arrayStreams.size() > 0) {
            StreamData s = arrayStreams.valueAt(0);
            LinearLayout l2 = findViewById(s.id);
            if (l2 != null) {
              updateBgForStream(l2, true);
              updateStreamActive(s.vId, s.streamUrl);
            }
          } else {
            activeStreamId = "";
            setRemoteVideoStreamUrl("");
          }
        }
        vScrollViewStreams.removeView(l);
      }
    }
    if (arrayStreams.size() == 0) {
      vRemoteStreams.setVisibility(View.GONE);
    }
    if (arrayStreams.size() == 1) {
      arrayStreams.forEach(
          (k, v) -> {
            LinearLayout l = findViewById(v.id);
            if (l != null) {
              l.setVisibility(View.GONE);
            }
          });
    }
  }

  public void setStreamActive(ReadableMap stream) {
    String vId = stream.getString("vId");
    String streamUrl = stream.getString("streamUrl");
    activeStreamId = vId;
    setRemoteVideoStreamUrl(streamUrl);
  }

  public void updateStreamActive(String vId, String streamUrl) {
    activeStreamId = vId;
    setRemoteVideoStreamUrl(streamUrl);
    Emitter.emit("updateStreamActive", vId);
  }

  public void setLocalStream(String streamUrl) {
    if (localStreamId != 0) {
      View existView = findViewById(localStreamId);
      if (existView != null) {
        vScrollViewStreams.removeView(existView);
      }
    }

    float scale = getResources().getDisplayMetrics().density;
    LinearLayout v = createStreamItemRelative(streamUrl);
    RelativeLayout r = (RelativeLayout) v.getChildAt(0);
    LinearLayout rl = new LinearLayout(this);
    rl.setOrientation(LinearLayout.HORIZONTAL);
    rl.setGravity(Gravity.CENTER);

    btnVideoItem = new Button(this);
    btnVideoItem.setBackground(getDrawableFromResources(R.drawable.btn_video_item));
    Button btnCameraRotate = new Button(this);
    btnCameraRotate.setBackground(getDrawableFromResources(R.drawable.btn_switch_camera));
    btnVideoItem.setOnClickListener(
        new View.OnClickListener() {
          @Override
          public void onClick(View v) {
            onBtnVideoClick(v);
          }
        });
    btnCameraRotate.setOnClickListener(
        new View.OnClickListener() {
          @Override
          public void onClick(View v) {
            onBtnSwitchCamera(v);
          }
        });
    LinearLayout.LayoutParams buttonParams =
        new LinearLayout.LayoutParams((int) (scale * 28), (int) (scale * 28));
    int margin = (int) (scale * 8);
    buttonParams.setMargins(margin, 0, margin, 0);

    btnVideoItem.setLayoutParams(buttonParams);
    btnCameraRotate.setLayoutParams(buttonParams);

    RelativeLayout.LayoutParams containerParams =
        new RelativeLayout.LayoutParams(
            RelativeLayout.LayoutParams.MATCH_PARENT, RelativeLayout.LayoutParams.WRAP_CONTENT);
    containerParams.addRule(RelativeLayout.ALIGN_PARENT_BOTTOM);
    rl.setBackgroundColor(Color.argb((int) (255 * 0.3), 0, 0, 0));

    int padding = (int) (scale * 2);
    rl.setPadding(padding, padding, padding, padding);
    rl.setLayoutParams(containerParams);
    rl.addView(btnVideoItem);
    rl.addView(btnCameraRotate);
    r.addView(rl);

    localStreamId = View.generateViewId();
    localStreamUrl = streamUrl;
    v.setId(localStreamId);
    vScrollViewStreams.addView(v);
  }

  public void onBtnSwitchCamera(View v) {
    Emitter.emit("switchCamera", uuid);
  }

  // show/hide call manage controls in video call
  public boolean hasManuallyToggledCallManageControls = false;
  public boolean isCallManageControlsHidden = false;
  public boolean isAvatarTalkingLoaded = false;
  // aiphone nurse-call AppToWeb I/F data (passed down from JS via setTalkingAvatar)
  public String aiphoneUrlInfo = "";
  public String aiphoneHc = "";
  public String aiphoneUrlInfoSent = "";
  public boolean isAvatarTalkingPageLoaded = false;
  public String avatarTalkingUrlLoading = "";

  public void toggleCallManageControls() {
    if (isCallManageControlsHidden) {
      showCallManageControls();
    } else {
      hideCallManageControls();
    }
  }

  public void showCallManageControls() {
    isCallManageControlsHidden = false;
    vCallManageControls.setVisibility(View.VISIBLE);
    vCallManage.bringToFront();
    btnUnlock.setVisibility(View.VISIBLE);
    // hidden while on hold or when the PBX sets webphone.call.hangup=false
    updateBtnDisabled("hangup", btnEndCall);
    updateBtnUnlockLabel();
  }

  public void hideCallManageControls() {
    isCallManageControlsHidden = true;
    vCallManageControls.setVisibility(View.GONE);
    vRemoteStreams.bringToFront();
    btnUnlock.setVisibility(View.GONE);
    btnEndCall.setVisibility(View.GONE);
  }

  // vIncomingCall
  public void updateLayoutManagerCall() {
    ((CardView) vCardAvatarTalking).setCardBackgroundColor(Color.WHITE);
    fitCallCard();
  }

  public void updateLayoutManagerCallLoading() {
    ConstraintLayout constraintLayout = findViewById(R.id.call_manager_layout);
    ConstraintSet constraintSet = new ConstraintSet();
    constraintSet.clone(constraintLayout);
    constraintSet.connect(
        R.id.btn_unlock, ConstraintSet.TOP, ConstraintSet.PARENT_ID, ConstraintSet.TOP, 50);
    constraintSet.connect(
        R.id.view_call_manage_loading,
        ConstraintSet.TOP,
        R.id.btn_unlock,
        ConstraintSet.BOTTOM,
        40);
    constraintSet.clear(R.id.view_call_manage_loading, ConstraintSet.BOTTOM);
    constraintSet.applyTo(constraintLayout);
  }

  public void updateLayoutManagerCallLoaded() {
    ConstraintLayout constraintLayout = findViewById(R.id.call_manager_layout);
    ConstraintSet constraintSet = new ConstraintSet();
    constraintSet.clone(constraintLayout);
    constraintSet.clear(R.id.btn_unlock, ConstraintSet.TOP);
    if (talkingAvatar == null || talkingAvatar.isEmpty()) {
      DisplayMetrics displayMetrics = new DisplayMetrics();
      getWindowManager().getDefaultDisplay().getMetrics(displayMetrics);
      int height = displayMetrics.heightPixels;
      int flexValue = height * 1 / 3;
      constraintSet.connect(
          R.id.btn_unlock, ConstraintSet.TOP, ConstraintSet.PARENT_ID, ConstraintSet.TOP, 50);
      constraintSet.connect(
          R.id.view_call_manage_controls,
          ConstraintSet.TOP,
          ConstraintSet.PARENT_ID,
          ConstraintSet.TOP,
          flexValue);
      constraintSet.connect(
          R.id.view_button_end,
          ConstraintSet.BOTTOM,
          ConstraintSet.PARENT_ID,
          ConstraintSet.BOTTOM,
          30);
    } else {
      constraintSet.connect(
          R.id.btn_unlock,
          ConstraintSet.BOTTOM,
          R.id.view_call_manage_controls,
          ConstraintSet.TOP,
          20);
      // the card above takes the free room, so the name keeps the board's distance to the buttons
      constraintSet.setMargin(R.id.view_time, ConstraintSet.BOTTOM, dp(25));
    }
    constraintSet.connect(
        R.id.view_call_manage_loading,
        ConstraintSet.BOTTOM,
        R.id.view_call_manage_controls,
        ConstraintSet.TOP,
        20);
    constraintSet.clear(R.id.view_call_manage_loading, ConstraintSet.TOP);
    constraintSet.applyTo(constraintLayout);
    if (talkingAvatar != null && !talkingAvatar.isEmpty()) {
      if (!isLarge) {
        updateLayoutManagerCall();
      }
      handleShowAvatarTalking();
    }
  }

  public void handleShowAvatarTalking() {
    if (isVideoCall) {
      disableAvatarTalking();
      return;
    }
    // board call-page-loading: a large page card spans the screen; a photo stays square
    ConstraintLayout.LayoutParams card =
        (ConstraintLayout.LayoutParams) vCardAvatarTalking.getLayoutParams();
    card.dimensionRatio =
        isLarge && !BrekekeUtils.isImageUrl(talkingAvatar) ? null : "1:1";
    boolean page = card.dimensionRatio == null;
    // board call-page: a page card takes all the room above the name (no cap), and the name
    // under it is the smaller one (design .callhead.sm)
    card.matchConstraintMaxHeight = page ? 0 : dp(234);
    vCardAvatarTalking.setLayoutParams(card);
    LargeFont.setSp(txtHeaderCallerName, page ? 24 : 30);
    // board call-page: white card, 1dp edge, title + site; a photo or the small round avatar has none
    if (page) {
      ((CardView) vCardAvatarTalking).setCardBackgroundColor(getColor(R.color.call_bg));
    }
    vCardAvatarTalking.setForeground(page ? getDrawable(R.drawable.fg_page_card) : null);
    vTalkingPage.findViewById(R.id.page_head).setVisibility(page ? View.VISIBLE : View.GONE);
    if (BrekekeUtils.isImageUrl(talkingAvatar)) {
      vTalkingPage.setVisibility(View.GONE);
      imgAvatarTalking.setVisibility(View.VISIBLE);
      Glide.with(this)
          .load(talkingAvatar)
          .diskCacheStrategy(DiskCacheStrategy.NONE)
          .skipMemoryCache(true)
          .placeholder(imgAvatarLoadingProgress)
          // board call-photo-failed: the initials, like a person with no photo
          .error(Initials.drawable(this, callerName))
          .centerCrop()
          .into(imgAvatarTalking);
    } else {
      imgAvatarTalking.setVisibility(View.GONE);
      vTalkingPage.setVisibility(View.VISIBLE);
      webViewAvatarTalking.setWebViewClient(
          new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
              super.onPageFinished(view, url);
              vWebViewAvatarTalkingLoading.setVisibility(View.GONE);
              if (talkingPageFailed) {
                return;
              }
              isAvatarTalkingLoaded = true;
              isAvatarTalkingPageLoaded = true;
              sendAiphonePhoneState();
            }

            @Override
            public void onReceivedError(
                WebView view, WebResourceRequest request, WebResourceError error) {
              super.onReceivedError(view, request, error);
              if (request.isForMainFrame()) {
                showTalkingPageFailed();
              }
            }

            @Override
            public void onReceivedHttpError(
                WebView view, WebResourceRequest request, WebResourceResponse response) {
              super.onReceivedHttpError(view, request, response);
              if (request.isForMainFrame()) {
                showTalkingPageFailed();
              }
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
              super.onPageStarted(view, url, favicon);
              isAvatarTalkingPageLoaded = false;
              aiphoneUrlInfoSent = "";
              // board call-page-loading: the site name + 'Loading…' on the card, not a bare spinner
              showPageHead(vWebViewAvatarTalkingLoading, talkingAvatar, true);
              ((TextView) findViewById(R.id.txt_talking_loading)).setText(L.pageLoading());
              vWebViewAvatarTalkingLoading.setVisibility(View.VISIBLE);
              if (webviewLogEnabled()) {
                view.evaluateJavascript(webviewConsoleForwardJs, null);
              }
              if (BrekekeUtils.aiphoneNurseCallEnabled) {
                view.evaluateJavascript(
                    "window.WebInterface = window.WebInterface || {"
                        + " display10key:function(){}, displayPhoneControl:function(){},"
                        + " updateUrlString:function(){}, callMainPage:function(){},"
                        + " closePhoneControl:function(){} };",
                    null);
              }
            }
          });
      // isAvatarTalkingLoaded only turns true when the first load finishes, so two calls
      // inside that window loaded the page twice and the page got updatePhoneState twice
      if (!isAvatarTalkingLoaded && !talkingAvatar.equals(avatarTalkingUrlLoading)) {
        // TODO:
        // webViewAvatar: BrekekeUtils.userAgentConfig != null
        // webViewAvatarTalking: !isAvatarTalkingLoaded
        // same as Try again: hides a failed block from an earlier try (board call-page-failed)
        retryTalkingPage();
      }
    }
  }

  // board app-android-call-perm: a sheet over the faded ring page, one row per access that is
  // off, Open Settings and Close; the call keeps ringing while it shows
  private android.app.Dialog permSheet;

  // the design's font (CallTheme): setTypeface(null, ..) would go back to the phone's own font
  private Typeface designFont(boolean bold) {
    return getResources().getFont(bold ? R.font.noto_sans_jp_bold : R.font.noto_sans_jp_regular);
  }

  private int dp(float v) {
    return Math.round(v * getResources().getDisplayMetrics().density);
  }

  private TextView permText(String s, float sp, int color, boolean bold) {
    TextView t = new TextView(this);
    t.setText(s);
    t.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, sp);
    t.setTextColor(color);
    if (bold) {
      t.setTypeface(designFont(true));
    }
    return t;
  }

  private void addPermRow(LinearLayout list, int icon, String label, String why) {
    LinearLayout row = new LinearLayout(this);
    row.setOrientation(LinearLayout.HORIZONTAL);
    row.setGravity(Gravity.CENTER_VERTICAL);
    row.setPadding(dp(12), dp(6), dp(12), dp(6));
    row.setMinimumHeight(dp(48));
    GradientDrawable bg = new GradientDrawable();
    bg.setColor(getColor(R.color.call_surface));
    bg.setCornerRadius(dp(8));
    row.setBackground(bg);
    ImageView img = new ImageView(this);
    img.setImageResource(icon);
    row.addView(img, new LinearLayout.LayoutParams(dp(24), dp(24)));
    LinearLayout texts = new LinearLayout(this);
    texts.setOrientation(LinearLayout.VERTICAL);
    TextView name = permText(label, 16, getColor(R.color.call_text), false);
    name.setTypeface(getResources().getFont(R.font.noto_sans_jp_medium));
    texts.addView(name);
    texts.addView(permText(why, 12, getColor(R.color.call_text3), false));
    LinearLayout.LayoutParams tp =
        new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
    tp.leftMargin = dp(12);
    row.addView(texts, tp);
    row.addView(permText(L.permOff(), 14, getColor(R.color.call_text2), false));
    LinearLayout.LayoutParams rp =
        new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    rp.topMargin = dp(12);
    list.addView(row, rp);
  }

  private void showRequestPermissions() {
    if (permSheet != null && permSheet.isShowing()) {
      permSheet.dismiss();
    }
    android.app.Dialog d =
        new android.app.Dialog(this, android.R.style.Theme_Translucent_NoTitleBar);
    permSheet = d;
    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setGravity(Gravity.BOTTOM);
    // the board fades the ring page to .35: white at .65 on top
    root.setBackgroundColor(Color.argb(166, 255, 255, 255));
    LinearLayout sheet = new LinearLayout(this);
    sheet.setOrientation(LinearLayout.VERTICAL);
    sheet.setPadding(dp(16), dp(24), dp(16), dp(16));
    GradientDrawable sbg = new GradientDrawable();
    sbg.setColor(Color.parseColor("#F6F8F9"));
    float r = dp(12);
    sbg.setCornerRadii(new float[] {r, r, r, r, 0, 0, 0, 0});
    sheet.setBackground(sbg);
    sheet.setElevation(dp(8));
    TextView title = permText(L.callPermTitle(), 20, getColor(R.color.call_text), true);
    title.setGravity(Gravity.CENTER_HORIZONTAL);
    sheet.addView(title);
    TextView why = permText(L.callPermWhy(), 14, getColor(R.color.call_text3), false);
    why.setGravity(Gravity.CENTER_HORIZONTAL);
    why.setPadding(0, dp(4), 0, dp(8));
    sheet.addView(why);
    if (checkSelfPermission(permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      addPermRow(sheet, R.drawable.ic_perm_mic, L.permMic(), L.permMicWhy());
    }
    if (checkSelfPermission(permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      addPermRow(sheet, R.drawable.ic_perm_camera, L.permCamera(), L.permCameraWhy());
    }
    if (VERSION.SDK_INT >= VERSION_CODES.S
        && checkSelfPermission(permission.BLUETOOTH_CONNECT)
            != PackageManager.PERMISSION_GRANTED) {
      addPermRow(sheet, R.drawable.ic_perm_bluetooth, L.permNearby(), L.permNearbyWhy());
    }
    TextView open = permText(L.openSettings(), 16, Color.WHITE, true);
    open.setGravity(Gravity.CENTER);
    open.setMinHeight(dp(48));
    open.setPadding(dp(12), dp(6), dp(12), dp(6));
    GradientDrawable obg = new GradientDrawable();
    obg.setColor(getColor(R.color.call_accent));
    obg.setCornerRadius(dp(8));
    open.setBackground(obg);
    LinearLayout.LayoutParams op =
        new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    op.topMargin = dp(24);
    sheet.addView(open, op);
    open.setOnClickListener(
        v -> {
          d.dismiss();
          Intent i =
              new Intent(
                  Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                  Uri.fromParts("package", BuildConfig.APPLICATION_ID, null));
          i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
          startActivity(i);
        });
    TextView close = permText(L.close(), 16, Color.parseColor("#1C7C92"), false);
    close.setTypeface(designFont(true));
    close.setGravity(Gravity.CENTER);
    close.setMinHeight(dp(48));
    close.setPadding(dp(12), dp(6), dp(12), dp(6));
    LinearLayout.LayoutParams cp =
        new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    cp.topMargin = dp(8);
    sheet.addView(close, cp);
    close.setOnClickListener(v -> d.dismiss());
    // with a large font the sheet can be taller than the screen: it scrolls
    ScrollView scroll = new ScrollView(this);
    scroll.addView(sheet);
    root.addView(
        scroll,
        new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
    d.setContentView(root);
    // Back closes it like Close; the call keeps ringing
    d.setCancelable(true);
    d.show();
  }

  private boolean checkAndRequestPermissions() {
    if (checkSelfPermission(permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        && checkSelfPermission(permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        && checkSelfPermission(permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED) {
      return true;
    }
    if (shouldShowRequestPermissionRationale(permission.RECORD_AUDIO)
        || shouldShowRequestPermissionRationale(permission.CAMERA)
        || shouldShowRequestPermissionRationale(permission.BLUETOOTH_CONNECT)) {
      showRequestPermissions();
      return false;
    }
    requestPermissions(
        new String[] {permission.RECORD_AUDIO, permission.CAMERA, permission.BLUETOOTH_CONNECT},
        PERMISSIONS_REQUEST_CODE);
    return false;
  }

  public void handleResultPermForCall(@NonNull int[] r) {
    if (r != null && r.length >= 3) {
      int bluetooth = PackageManager.PERMISSION_GRANTED;
      // https://developer.android.com/guide/topics/connectivity/bluetooth/permissions
      if (VERSION.SDK_INT >= VERSION_CODES.S) {
        bluetooth = r[2];
      }
      if (r[0] == PackageManager.PERMISSION_GRANTED
          && r[1] == PackageManager.PERMISSION_GRANTED
          && bluetooth == PackageManager.PERMISSION_GRANTED) {
        handleClickAnswerCall();
      } else {
        showRequestPermissions();
        String detail = "audio=" + r[0] + " camera=" + r[1] + " bluetooth=" + bluetooth;
        debug("PERMISSIONS_REQUEST_CODE " + detail);
      }
    } else {
      // handle the case doesn't have enough elements
    }
  }

  @Override
  public void onRequestPermissionsResult(
      int code, @NonNull String[] permissions, @NonNull int[] r) {
    super.onRequestPermissionsResult(code, permissions, r);
    switch (code) {
      case PERMISSIONS_REQUEST_CODE:
        handleResultPermForCall(r);
        break;
    }
  }

  private void handleClickAnswerCall() {
    setCallAnswered();
    vCardAvatarTalking.setVisibility(View.GONE);
    vCallManageControls.setVisibility(View.GONE);
    updateLayoutManagerCallLoading();
  }

  public void onBtnAnswerClick(View v) {
    if (answered) {
      return;
    }
    if (checkAndRequestPermissions()) {
      handleClickAnswerCall();
    }
  }

  public void onBtnRejectClick(View v) {
    BrekekeUtils.putUserActionRejectCall(uuid);
    Emitter.emit("rejectCall", "CalleeClickReject-" + uuid);
    answered = false;
    BrekekeUtils.remove(uuid);
  }

  public void onBtnChatClick(View v) {
    Emitter.emit("navChat", uuid);
    openMainActivity();
  }

  // vCallManage
  public void onViewCallManageClick(View v) {
    if (!isVideoCall) {
      return;
    }
    hasManuallyToggledCallManageControls = true;
    toggleCallManageControls();
  }

  public void onBtnUnlockClick(View v) {
    // already invoked in onKeyguardDismissSucceeded
    updateBtnUnlockLabel();
    int n =
        BrekekeUtils.jsCallsSize > BrekekeUtils.activitiesSize
            ? BrekekeUtils.jsCallsSize
            : BrekekeUtils.activitiesSize;
    if (n > 1) {
      Emitter.emit("showBackgroundCall", uuid);
      openMainActivity();
    }
  }

  public void onBtnBackPress(View v) {
    onBackPressed();
  }

  public void onBtnTransferClick(View v) {
    Emitter.emit("transfer", uuid);
    openMainActivity();
  }

  public void onBtnParkClick(View v) {
    Emitter.emit("park", uuid);
    openMainActivity();
  }

  public void onBtnVideoClick(View v) {
    Emitter.emit("video", uuid);
    updateUILayoutManagerCall(!isVideoCall);
  }

  public void onBtnSpeakerClick(View v) {
    btnSpeaker.setSelected(!v.isSelected());
    labelLit(txtSpeakerBtn, btnSpeaker.isSelected());
    Emitter.emit("speaker", uuid);
  }

  public void onBtnMuteClick(View v) {
    btnMute.setSelected(!v.isSelected());
    updateMuteBtnLabel();
    Emitter.emit("mute", uuid);
  }

  public void onBtnRecordClick(View v) {
    if (!v.isActivated()) {
      Emitter.emit("record", uuid);
    }
  }

  public void onBtnDtmfClick(View v) {
    Emitter.emit("dtmf", uuid);
    openMainActivity();
  }

  public void onBtnHoldClick(View v) {
    if (!v.isActivated()) {
      Emitter.emit("hold", uuid);
    }
  }

  public void onRequestUnlock(View v) {
    if (!BrekekeUtils.isLocked()) {
      onKeyguardDismissSucceeded(v);
      return;
    }
    BrekekeUtils.km.requestDismissKeyguard(
        this,
        new KeyguardManager.KeyguardDismissCallback() {
          @Override
          public void onDismissSucceeded() {
            super.onDismissSucceeded();
            onKeyguardDismissSucceeded(v);
          }
        });
  }

  public void onKeyguardDismissSucceeded(View v) {
    if (v == null) {
      return;
    }
    int id = v.getId();
    if (id == R.id.btn_unlock) {
      onBtnUnlockClick(v);
    } else if (id == R.id.btn_transfer) {
      onBtnTransferClick(v);
    } else if (id == R.id.btn_park) {
      onBtnParkClick(v);
    } else if (id == R.id.btn_dtmf) {
      onBtnDtmfClick(v);
    } else if (id == R.id.btn_video) {
      onBtnVideoClick(v);
    } else if (id == R.id.btn_back) {
      onBtnBackPress(v);
    } else if (id == R.id.txt_conection_status) {
      onConnectionStatusClick(v);
    } else if (id == R.id.btn_chat) {
      onBtnChatClick(v);
    }
  }

  public void onConnectionStatusClick(View v) {
    Emitter.emit("connectionRequest", "");
  }

  @Override
  public void onClick(View v) {
    int id = v.getId();
    if (id == R.id.btn_back) {
      onRequestUnlock(v);
    } else if (id == R.id.btn_answer) {
      onBtnAnswerClick(v);
    } else if (id == R.id.btn_reject) {
      onBtnRejectClick(v);
    } else if (id == R.id.view_call_manage || id == R.id.call_manager_layout) {
      onViewCallManageClick(v);
    } else if (id == R.id.btn_unlock) {
      onRequestUnlock(v);
    } else if (id == R.id.btn_transfer) {
      onRequestUnlock(v);
    } else if (id == R.id.btn_park) {
      onRequestUnlock(v);
    } else if (id == R.id.btn_video) {
      onBtnVideoClick(v);
    } else if (id == R.id.btn_speaker) {
      onBtnSpeakerClick(v);
    } else if (id == R.id.btn_mute) {
      onBtnMuteClick(v);
    } else if (id == R.id.btn_record) {
      onBtnRecordClick(v);
    } else if (id == R.id.btn_dtmf) {
      onRequestUnlock(v);
    } else if (id == R.id.btn_hold) {
      onBtnHoldClick(v);
    } else if (id == R.id.btn_end_call) {
      onBtnRejectClick(v);
    } else if (id == R.id.btn_chat) {
      onRequestUnlock(v);
    } else if (id == R.id.txt_conection_status) {
      onRequestUnlock(v);
    }
  }

  private void setCallAnswered() {
    answered = true;
    showLine();
    BrekekeUtils.putUserActionAnswerCall(uuid);
    Emitter.emit("answerCall", uuid);
    Ringtone.stop();
    vIncomingCall.setVisibility(View.GONE);
    // answered: the ring line goes, a still-open PBX problem moves to the bar on top
    updateConnectionStatus(connMsg, connFailure, connWeak);
    vHeaderIncomingCall.setVisibility(View.GONE);
    vCallManage.setVisibility(View.VISIBLE);
    vNavHeader.setVisibility(View.VISIBLE);
    destroyAvatarWebView();
  }

  public void onCallConnected() {
    if (!answered) {
      setCallAnswered();
      return;
    }

    long answeredAt = System.currentTimeMillis();
    startTimer(answeredAt);
    vCallManageLoading.setVisibility(View.GONE);
    btnChat.setVisibility(View.VISIBLE);
    if (isVideoCall || talkingAvatar == null || talkingAvatar.isEmpty()) {
      vCardAvatarTalking.setVisibility(View.GONE);
    } else {
      vCardAvatarTalking.setVisibility(View.VISIBLE);
    }
    vCallManageControls.setVisibility(View.VISIBLE);
    updateLayoutManagerCallLoaded();
  }

  public void disableAvatarTalking() {
    vCardAvatarTalking.setVisibility(View.GONE);
    // update position to top for btn Unlock
    ConstraintLayout constraintLayout = findViewById(R.id.call_manager_layout);
    ConstraintSet constraintSet = new ConstraintSet();
    constraintSet.clone(constraintLayout);
    constraintSet.clear(R.id.btn_unlock, ConstraintSet.TOP);
    constraintSet.connect(
        R.id.btn_unlock, ConstraintSet.TOP, ConstraintSet.PARENT_ID, ConstraintSet.TOP, 50);
    constraintSet.connect(
        R.id.view_call_manage_controls, ConstraintSet.TOP, R.id.btn_unlock, ConstraintSet.TOP, 50);
    constraintSet.applyTo(constraintLayout);
  }

  public void enableAvatarTalking() {
    // update position to bottom for btn Unlock
    ConstraintLayout constraintLayout = findViewById(R.id.call_manager_layout);
    ConstraintSet constraintSet = new ConstraintSet();
    constraintSet.clone(constraintLayout);
    constraintSet.clear(R.id.btn_unlock, ConstraintSet.TOP);
    constraintSet.connect(
        R.id.btn_unlock,
        ConstraintSet.BOTTOM,
        R.id.view_call_manage_controls,
        ConstraintSet.TOP,
        20);
    constraintSet.applyTo(constraintLayout);

    vCardAvatarTalking.setVisibility(View.VISIBLE);
    // load image content
    handleShowAvatarTalking();
  }

  public void updateUILayoutManagerCall(boolean isVideoCall) {
    if (isVideoCall || talkingAvatar == null || talkingAvatar.isEmpty()) {
      disableAvatarTalking();
    }
  }

  public void setBtnVideoSelected(boolean _isVideoCall, boolean _isMuted) {
    if (isVideoCall != _isVideoCall) {
      isVideoCall = _isVideoCall;
      updateUILayoutManagerCall(isVideoCall);
    }
    if (isMuted != _isMuted) {
      isMuted = _isMuted;
    }
    boolean isSelected = _isVideoCall && !_isMuted;
    btnVideo.setSelected(isSelected);
    if (btnVideoItem != null) {
      btnVideoItem.setSelected(isSelected);
    }
    checkVideoLocalEnable();
  }

  public void checkVideoLocalEnable() {
    if (localStreamId != 0) {
      LinearLayout existView = findViewById(localStreamId);
      RelativeLayout child = (RelativeLayout) existView.getChildAt(0);
      if (existView != null) {
        WebRTCView w = (WebRTCView) child.getChildAt(0);
        if (child != null && w != null) {
          w.setVisibility(isMuted ? View.GONE : View.VISIBLE);
        }
      }
    }
  }

  public void setOptionsRemoteStream(ReadableArray arr) {
    for (int i = 0; i < arr.size(); i++) {
      ReadableMap streamItem = arr.getMap(i);
      String vId = streamItem.getString("vId");
      boolean enableVideo = streamItem.getBoolean("enableVideo");
      StreamData sD = arrayStreams.get(vId);

      if (sD != null) {
        LinearLayout l = findViewById(sD.id);
        if (l != null) {
          if (enableVideo == true) {
            if (l.getChildAt(0) == null) {
              WebRTCView rtcView = createNewRTCView(sD.streamUrl);
              l.addView(rtcView);
            }
            if (sD.vId.equals(activeStreamId)) {
              setRemoteVideoStreamUrl(sD.streamUrl);
            }
          } else {
            if (l.getChildAt(0) != null) {
              l.removeViewAt(0);
            }
            if (sD.vId.equals(activeStreamId)) {
              setRemoteVideoStreamUrl("");
            }
          }
        }
      }
    }
  }

  public void setBtnHoldSelected(boolean holding) {
    if (btnHold.isActivated()) {
      return;
    }
    btnHold.setSelected(holding);
    updateBtnHoldLabel();
    updateBtnDisabled("hangup", btnEndCall);
    // board call-hold: End call stays, the timer line becomes 'On hold 0:42'
    if (holding && heldAt == 0) {
      heldAt = System.currentTimeMillis();
    } else if (!holding) {
      heldAt = 0;
    }
    updateOnHoldText();
    txtDurationCall.setVisibility(holding ? View.GONE : View.VISIBLE);
    txtCallIsOnHold.setVisibility(holding ? View.VISIBLE : View.GONE);
    updateVideoHeld();
  }

  // board call-video-held. Hold ends the remote stream on Android: updateDisplayVideo(true)
  // drops vWebrtcVideo but keeps the black video area (vWebrtc) shown, so the box must gate
  // on vWebrtc alone (Samsung A50 (6): it gated on vWebrtcVideo too and never showed, the
  // held screen was all black). Runs again when the stream drops or comes back.
  public void updateVideoHeld() {
    var holding = btnHold.isSelected();
    // isVideoCall stays true after the user turns video off (vWebrtc is then GONE)
    var isShowingVideo = vWebrtc.getVisibility() == View.VISIBLE;
    // board call-video-held: initials + 'On hold: video paused', not black + a spinner that
    // reads as the video loading or broken
    videoLoading.setVisibility(View.GONE);
    vVideoHeld.setVisibility(holding && isShowingVideo ? View.VISIBLE : View.GONE);
    if (holding && isShowingVideo) {
      // the held box is the dark video box between the name lines and the call buttons
      // (board call-video-held): no text over the buttons or over 'On hold 0:42'
      vVideoHeld.post(
          () -> {
            int[] w = new int[2];
            int[] c = new int[2];
            int[] t = new int[2];
            View vTime = findViewById(R.id.view_time);
            vWebrtc.getLocationOnScreen(w);
            vCallManageControls.getLocationOnScreen(c);
            vTime.getLocationOnScreen(t);
            int gap = dp(16);
            int top = Math.max(0, t[1] + vTime.getHeight() - w[1]) + gap;
            int below = Math.max(0, vWebrtc.getHeight() - (c[1] - w[1])) + gap;
            RelativeLayout.LayoutParams p =
                new RelativeLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            p.setMargins(gap, top, gap, below);
            vVideoHeld.setLayoutParams(p);
            fitVideoHeld(vWebrtc.getHeight() - top - below);
          });
    }
    if (isShowingVideo && vWebrtcVideo != null) {
      vWebrtcVideo.setVisibility(holding ? View.GONE : View.VISIBLE);
    }
  }

  // the held box is short on a small phone (Samsung A03: ~85 dp): the 96 dp disc filled it and
  // cut 'On hold: video paused' in half. Shrink the disc to fit; drop the line when it does
  // not fit ('On hold 0:42' above says it already). A number has no initials: no blank disc.
  private void fitVideoHeld(int h) {
    var hasInitials = !TextUtils.isEmpty(txtVideoHeldInitials.getText());
    int line = dp(16 + 24);
    int disc = Math.min(dp(96), h - dp(16));
    var showLine = !hasInitials || h - disc >= line + dp(16);
    if (hasInitials && showLine) {
      disc = Math.min(disc, h - line - dp(16));
    }
    var showDisc = hasInitials && disc >= dp(40);
    txtVideoHeldInitials.setVisibility(showDisc ? View.VISIBLE : View.GONE);
    if (showDisc) {
      var lp = txtVideoHeldInitials.getLayoutParams();
      lp.width = disc;
      lp.height = disc;
      txtVideoHeldInitials.setLayoutParams(lp);
      txtVideoHeldInitials.setTextSize(TypedValue.COMPLEX_UNIT_PX, disc * 0.35f);
    }
    txtVideoHeld.setVisibility(showLine || !showDisc ? View.VISIBLE : View.GONE);
    var tp = (LinearLayout.LayoutParams) txtVideoHeld.getLayoutParams();
    tp.topMargin = showDisc ? dp(16) : 0;
    txtVideoHeld.setLayoutParams(tp);
  }

  public void setBtnMuteSelected(boolean isMute) {
    btnMute.setSelected(isMute);
    updateMuteBtnLabel();
  }

  public void setBtnSpeakerSelected(boolean isSpeakerOn) {
    btnSpeaker.setSelected(isSpeakerOn);
    labelLit(txtSpeakerBtn, isSpeakerOn);
  }

  // the nurse call setting and the url info arrive from js separately and either can land
  // after the page has finished loading, so the send is retried from all three places.
  // isAvatarTalkingPageLoaded is not isAvatarTalkingLoaded: that one stays true forever and
  // would let a js trigger send into a page that is still loading, marking it sent and
  // making onPageFinished skip the only send that would have worked
  public void sendAiphonePhoneState() {
    if (!BrekekeUtils.aiphoneNurseCallEnabled
        || !isAvatarTalkingPageLoaded
        || aiphoneUrlInfo == null
        || aiphoneUrlInfo.isEmpty()
        || aiphoneUrlInfo.equals(aiphoneUrlInfoSent)) {
      return;
    }
    aiphoneUrlInfoSent = aiphoneUrlInfo;
    webViewAvatarTalking.evaluateJavascript(
        "try{window.updatePhoneState&&window.updatePhoneState("
            + org.json.JSONObject.quote(aiphoneUrlInfo)
            + ","
            + org.json.JSONObject.quote(aiphoneHc == null ? "" : aiphoneHc)
            + ",2,0)}catch(e){}",
        null);
  }

  public void setImageTalkingUrl(String url, boolean _isLarge, String urlInfo, String hc) {
    aiphoneUrlInfo = urlInfo == null ? "" : urlInfo;
    aiphoneHc = hc == null ? "" : hc;
    sendAiphonePhoneState();
    if (url.equalsIgnoreCase(talkingAvatar)) {
      return;
    }
    talkingAvatar = url;
    isLarge = _isLarge;
    handleShowAvatarTalking();
  }

  public void setRingingAvatar(String url, String size) {
    if (destroyed || answered || TextUtils.isEmpty(url) || url.equalsIgnoreCase(avatar)) {
      return;
    }
    debug("setRingingAvatar: " + url);
    avatar = url;
    if (!TextUtils.isEmpty(size)) {
      avatarSize = size;
    }
    // updateHeader sets the card height to 0 when the push had no image; without this the new image stays hidden
    int px = (int) (96 * getResources().getDisplayMetrics().density);
    vCardAvatar.getLayoutParams().height = px;
    vCardAvatar.getLayoutParams().width = px;
    updateHeader();
    vCardAvatar.requestLayout();
  }

  public void setRecordingStatus(boolean isRecording) {
    debug("setRecordingStatus: " + isRecording);
    btnRecord.setSelected(isRecording);
  }

  public void forceFinish() {
    destroyed = true;
    try {
      finish();
    } catch (Exception e) {
      error("forceFinish", e.getMessage());
    }
  }

  public void finishRemoveTask() {
    destroyed = true;
    try {
      finishAndRemoveTask();
    } catch (Exception e) {
      error("finishRemoveTask", e.getMessage());
    }
  }

  public void reorderToFront() {
    Intent i = new Intent(this, IncomingCallActivity.class);
    i.setFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
    startActivity(i);
    updateBtnUnlockLabel();
  }

  // ==========================================================================
  // stop ringtone on any press and custom back btn handler
  @Override
  public boolean dispatchKeyEvent(KeyEvent e) {
    int k = e.getKeyCode();
    int a = e.getAction();
    debug("onKeyDown k=" + k + " a=" + a);
    // stop ringtone if any of the hardware key press
    Ringtone.stop();
    // handle back btn press, remember that this event fire twice, down/up
    if (k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_SOFT_LEFT) {
      if (a == KeyEvent.ACTION_DOWN) {
        if (BrekekeUtils.isLocked()) {
          onRequestUnlock(null);
        } else {
          onBackPressed();
        }
      }
      return true;
    }
    return super.dispatchKeyEvent(e);
  }

  // ==========================================================================
  // timer to count talking time
  public Timer timer;
  public TimerTask timerTask;

  public void startTimer(long answeredAt) {
    if (timerTask != null) {
      return;
    }
    timerTask =
        new TimerTask() {
          @Override
          public void run() {
            runOnUiThread(
                () -> {
                  long now = System.currentTimeMillis();
                  long ms = now - answeredAt;
                  txtDurationCall.setText(getTimerText(ms));
                  updateOnHoldText();
                });
          }
        };
    timer.scheduleAtFixedRate(timerTask, 0, 1000);
  }

  // 3:12 or 1:03:12, like the RN Duration on the call page (boards call-talk, call-hold)
  public String getTimerText(long ms) {
    long t = Math.max(0, ms / 1000);
    long h = t / 3600;
    long m = (t % 3600) / 60;
    long s = t % 60;
    return h > 0
        ? h + ":" + String.format("%02d", m) + ":" + String.format("%02d", s)
        : m + ":" + String.format("%02d", s);
  }

  public void updateOnHoldText() {
    if (txtCallIsOnHold == null) {
      return;
    }
    String t = L.callIsOnHold();
    if (heldAt > 0) {
      t += " " + getTimerText(System.currentTimeMillis() - heldAt);
    }
    txtCallIsOnHold.setText(t);
  }

  public boolean isShowingVideo() {
    return vWebrtc != null && vWebrtc.getVisibility() == View.VISIBLE;
  }

  // the page is white; over the black video the words turn white so they stay readable
  public void updateTextColorsForVideo() {
    boolean v = isShowingVideo();
    int c1 = getColor(v ? R.color.white : R.color.call_text);
    int c2 = getColor(v ? R.color.white : R.color.call_text2);
    int c3 = getColor(v ? R.color.white : R.color.call_text3);
    txtHeaderCallerName.setTextColor(c1);
    txtCallIsOnHold.setTextColor(c1);
    txtCallWeak.setTextColor(c1);
    txtHeaderCallerNumber.setTextColor(c3);
    txtDurationCall.setTextColor(c2);
    txtConnecting.setTextColor(c2);
    for (TextView t :
        new TextView[] {
          txtTransferBtn, txtParkBtn, txtVideoBtn, txtSpeakerBtn, txtMuteBtn, txtRecordBtn, txtDtmfBtn
        }) {
      t.setTextColor(c2);
    }
    updateBtnHoldLabel();
    updateMuteBtnLabel();
    labelLit(txtSpeakerBtn, btnSpeaker.isSelected());
  }

  // ==========================================================================
  // private utils

  private void debug(String d) {
    Emitter.debug("IncomingCallActivity " + callerName + " " + d);
  }

  private void error(String k, String d) {
    Emitter.error("IncomingCallActivity " + callerName + " " + k, d);
  }

  private boolean webviewLogEnabled() {
    return BrekekeUtils.webviewLogEnabled;
  }

  private static final String webviewConsoleForwardJs =
      "if(!window.__brekekeConsoleForwarded){window.__brekekeConsoleForwarded=true;"
          + "window.addEventListener('error',function(e){console.error('[WebView] '+(e.message||e)+' '+(e.filename||'')+':'+(e.lineno||''));});"
          + "window.addEventListener('unhandledrejection',function(e){console.error('[WebView] unhandledrejection: '+((e.reason&&(e.reason.stack||e.reason.message))||e.reason));});}";

  private void attachWebviewConsoleForward(WebView view) {
    view.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public void onReceivedTitle(WebView v, String title) {
            super.onReceivedTitle(v, title);
            if (v == webViewAvatarTalking) {
              showPageTitle(vTalkingPage, talkingAvatar, title);
            } else if (v == webViewAvatar) {
              showPageTitle(vRingingPage, avatar, title);
            }
          }

          @Override
          public boolean onConsoleMessage(ConsoleMessage cm) {
            if (webviewLogEnabled()) {
              String msg =
                  "[WebView] " + cm.message() + " (" + cm.sourceId() + ":" + cm.lineNumber() + ")";
              if (cm.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                Emitter.error(msg);
              } else {
                Emitter.debug(msg);
              }
            }
            return true;
          }
        });
  }
}
