package com.brekeke.phonedev.ai;

import android.os.Handler;
import android.os.HandlerThread;
import android.os.Process;
import android.os.SystemClock;
import android.util.Log;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import java.io.File;
import java.util.HashMap;
import java.util.Map;

// The Android side of src/utils/aiAudio.ts, as ios/BrekekePhone/BrekekeAiAudio.m: between start()
// and stop() one WAV clip per spoken phrase, 'you' and 'them', sent as 'aiAudioClip'. Nothing is
// sent anywhere; JS deletes each clip once the model has read it. All work is on one worker thread.
public class BrekekeAiAudio extends ReactContextBaseJavaModule implements ClipCutter.Out {
  public static final String NAME = "BrekekeAiAudio";
  private static final String TAG = CallAudioTap.TAG;
  private static final int EVERY_MS = 200;

  private final HandlerThread thread;
  private final Handler worker;
  // worker thread only
  private String dir;
  private final Map<String, ClipCutter.Call> calls = new HashMap<>(); // by clip folder
  private ClipCutter you;
  private ClipCutter them;
  private short[] buf;
  private long t0;
  private int ticks;

  public BrekekeAiAudio(ReactApplicationContext ctx) {
    super(ctx);
    thread = new HandlerThread("brekeke.ai.audio", Process.THREAD_PRIORITY_BACKGROUND);
    thread.start();
    worker = new Handler(thread.getLooper());
  }

  @Override
  public String getName() {
    return NAME;
  }

  // dir: where the clips go. Starts hearing the call audio until stop()
  @ReactMethod
  public void start(String d) {
    run(
        () -> {
          finish();
          if (!CallAudioTap.installed) {
            Log.w(TAG, "no start: the mic side cannot be heard"); // half a call is worse than none
            return;
          }
          var f = new File(d);
          if (!f.isDirectory() && !f.mkdirs()) {
            Log.w(TAG, "cannot make the clip folder");
            return;
          }
          dir = d;
          var call = ClipCutter.Call.of(calls, d, SystemClock.elapsedRealtime());
          you = new ClipCutter("you", f, call.counter, this);
          them = new ClipCutter("them", f, call.counter, this);
          you.setMuted(CallAudioTap.micMuted);
          buf = new short[48000 * 8];
          CallAudioTap.you.clear();
          CallAudioTap.them.clear();
          t0 = call.began;
          ticks = 0;
          CallAudioTap.on = true;
          Log.i(TAG, "start, mic muted " + CallAudioTap.micMuted);
          worker.postDelayed(tick, EVERY_MS);
        });
  }

  // stops hearing; the phrase being spoken is sent as a last clip
  @ReactMethod
  public void stop() {
    run(this::finish);
  }

  // the call's mute is on the WebRTC track, which the mic callback does not see: JS tells us
  @ReactMethod
  public void setMuted(boolean m) {
    CallAudioTap.micMuted = m;
    run(
        () -> {
          if (you == null) {
            return;
          }
          // what is not cut yet is dropped, the open phrase ends here
          var ring = CallAudioTap.you;
          var frames = ring.clear() / Math.max(1, ring.channels);
          you.skip(frames * 1000 / Math.max(1, ring.rate));
          you.setMuted(m);
          Log.i(TAG, "mic muted " + m);
        });
  }

  // NativeEventEmitter asks for both
  @ReactMethod
  public void addListener(String event) {}

  @ReactMethod
  public void removeListeners(double count) {}

  @Override
  public void invalidate() {
    stop();
    thread.quitSafely();
    super.invalidate();
  }

  private final Runnable tick =
      new Runnable() {
        @Override
        public void run() {
          BrekekeAiAudio.this.run(
              () -> {
                if (you == null) {
                  return;
                }
                drain();
                if (++ticks % 25 == 0) {
                  Log.i(
                      TAG,
                      "heard you " + you.heardMs() + " ms peak " + you.takePeak() + " floor "
                          + you.floor() + " rate " + CallAudioTap.you.rate + ", them "
                          + them.heardMs() + " ms peak " + them.takePeak() + " floor "
                          + them.floor() + " rate " + CallAudioTap.them.rate);
                }
                worker.postDelayed(this, EVERY_MS);
              });
        }
      };

  // an error here never reaches the call: the clips just stop
  private void run(Runnable r) {
    worker.post(
        () -> {
          try {
            r.run();
          } catch (Throwable e) {
            Log.w(TAG, "clips stopped: " + e);
            off();
          }
        });
  }

  private void off() {
    CallAudioTap.on = false;
    worker.removeCallbacks(tick);
    you = null;
    them = null;
    buf = null;
  }

  private void finish() {
    if (you == null) {
      return;
    }
    drain();
    CallAudioTap.on = false;
    you.finish();
    them.finish();
    off();
    Log.i(TAG, "stop");
  }

  private void drain() {
    var now = SystemClock.elapsedRealtime() - t0;
    take(CallAudioTap.you, you, now);
    take(CallAudioTap.them, them, now);
  }

  private void take(ClipRing ring, ClipCutter c, long now) {
    var n = ring.read(buf);
    var rate = ring.rate;
    var channels = ring.channels;
    var lost = ring.takeLost();
    if (lost > 0) {
      var ms = lost / Math.max(1, channels) * 1000 / Math.max(1, rate);
      Log.w(TAG, "the worker fell behind, skipped " + ms + " ms");
      c.skip(ms);
    }
    if (n > 0) {
      c.feed(buf, n, rate, channels, now);
    } else {
      c.idle(now);
    }
  }

  @Override
  public void clip(ClipCutter.Clip c) {
    Log.i(
        TAG,
        "clip " + new File(c.path).getName() + " " + c.ms + " ms, speech " + c.speech + " ms");
    var ctx = getReactApplicationContext();
    if (!ctx.hasActiveReactInstance()) {
      return;
    }
    var m = Arguments.createMap();
    m.putString("who", c.who);
    m.putString("path", c.path);
    m.putString("dir", dir);
    m.putDouble("at", c.at);
    m.putInt("ms", c.ms);
    m.putInt("speech", c.speech);
    m.putInt("peak", c.peak);
    m.putInt("floor", c.floor);
    m.putInt("dropped", c.dropped);
    ctx.emitDeviceEvent("aiAudioClip", m);
  }

  @Override
  public void log(String s) {
    Log.w(TAG, s);
  }
}
