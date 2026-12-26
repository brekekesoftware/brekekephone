package com.brekeke.phonedev.ai;

import android.content.Context;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.util.Log;
import com.oney.WebRTCModule.WebRTCModuleOptions;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import org.webrtc.audio.JavaAudioDeviceModule;

// Hears the call inside WebRTC, without a second recorder and without touching the call's sound:
// - "you": WebRTC's own callback with a copy of each 10 ms it recorded (install)
// - "them": app/ai-audio-tap.gradle swaps WebRTC's one AudioTrack.write for write() below
// The sound threads only copy into the rings; BrekekeAiAudio's worker cuts the clips.
public final class CallAudioTap {
  static final String TAG = "BrekekeAiAudio";
  private static final int RING = 48000 * 8;
  static final ClipRing you = new ClipRing(RING);
  static final ClipRing them = new ClipRing(RING);
  static volatile boolean on;
  // our mute is on the track: the callback below still gets the real voice
  static volatile boolean micMuted;
  static volatile boolean installed;

  private CallAudioTap() {}

  // before WebRTCModule is made: the same audio module as the library's own, plus the mic callback.
  // On any failure the option stays null and the library makes its own: the call works, no clips.
  public static void install(Context ctx) {
    try {
      var adm =
          JavaAudioDeviceModule.builder(ctx.getApplicationContext())
              .setEnableVolumeLogger(false)
              .setSamplesReadyCallback(CallAudioTap::onMic)
              .createAudioDeviceModule();
      WebRTCModuleOptions.getInstance().audioDeviceModule = adm;
      installed = true;
      Log.i(TAG, "our audio module in use");
    } catch (Throwable e) {
      Log.w(TAG, "no audio module of ours, the library's own is used: " + e);
    }
  }

  // record thread
  private static void onMic(JavaAudioDeviceModule.AudioSamples s) {
    if (!on) {
      return;
    }
    try {
      if (s.getAudioFormat() != AudioFormat.ENCODING_PCM_16BIT) {
        return;
      }
      you.rate = s.getSampleRate();
      you.channels = s.getChannelCount();
      var data = s.getData();
      if (micMuted) {
        you.pushZeros(data.length / 2);
      } else {
        you.push(ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN), data.length);
      }
    } catch (Throwable e) {
      failed("mic", e);
    }
  }

  // playout thread, in place of AudioTrack.write: the real call always runs and its count goes back
  // to WebRTC unchanged. The copy comes first, as the write moves the buffer's position.
  public static int write(AudioTrack t, ByteBuffer b, int size, int mode) {
    if (on) {
      try {
        them.rate = t.getSampleRate();
        them.channels = t.getChannelCount();
        them.push(b.duplicate().order(ByteOrder.nativeOrder()), size);
      } catch (Throwable e) {
        failed("playout", e);
      }
    }
    return t.write(b, size, mode);
  }

  private static void failed(String side, Throwable e) {
    on = false;
    Log.w(TAG, "copy failed (" + side + "), no more clips: " + e);
  }
}
