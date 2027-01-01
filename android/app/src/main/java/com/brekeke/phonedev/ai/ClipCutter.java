package com.brekeke.phonedev.ai;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

// One speaker: sound at any rate -> 16 kHz mono, cut into phrases by loudness, one WAV per phrase.
// The numbers are the iPhone's (ios/BrekekePhone/BrekekeAiAudio.m). Used by one thread only.
// No Android imports: JVM tests.
public final class ClipCutter {
  public static final int OUT_RATE = 16000;
  private static final int FRAME = OUT_RATE / 50; // 20 ms
  private static final int END_QUIET_MS = 600;
  private static final int MAX_MS = 8000;
  private static final int MIN_SPEECH_MS = 400;
  private static final int GAP_MS = 500;

  public static final class Clip {
    public String who;
    public String path;
    public long at;
    public int ms;
    public int speech;
    public int peak;
    public int floor;
    public int dropped;
  }

  // One call's clips. A call is not heard while another one is talked to: back on it, its numbering
  // and its clock go on, so no clip is written over an earlier one and the order stays
  public static final class Call {
    final AtomicInteger counter = new AtomicInteger(); // one numbering for both speakers
    final long began;

    private Call(long now) {
      began = now;
    }

    static Call of(Map<String, Call> calls, String dir, long now) {
      var c = calls.get(dir);
      if (c == null) {
        calls.put(dir, c = new Call(now));
      }
      return c;
    }
  }

  public interface Out {
    void clip(Clip c);

    void log(String s);
  }

  private final String who;
  private final File dir;
  private final AtomicInteger counter; // one numbering for both speakers
  private final Out out;

  // resampler: in units of 1/16000 of an input sample, one output sample is `rate` units wide
  private int rate;
  private long sum;
  private int filled;
  private final short[] frame = new short[FRAME];
  private int frameLen;

  private final short[] clip = new short[OUT_RATE / 1000 * MAX_MS];
  private int clipLen;
  private double noiseFloor = 300;
  private int silentMs;
  private int speechMs;
  private int droppedMs;
  private long startMs;
  private long heardMs; // the clock of this speaker, ms since start
  private long fedAt; // when the last sound came
  private double clipPeak;
  private double peak;
  private boolean muted;
  private boolean writeFailed;

  public ClipCutter(String who, File dir, AtomicInteger counter, Out out) {
    this.who = who;
    this.dir = dir;
    this.counter = counter;
    this.out = out;
  }

  // n interleaved samples; nowMs = ms since the clips started
  public void feed(short[] in, int n, int inRate, int channels, long nowMs) {
    if (n <= 0 || inRate <= 0 || channels <= 0) {
      return;
    }
    var frames = n / channels;
    var durMs = frames * 1000L / inRate;
    if (nowMs - fedAt - durMs > GAP_MS) {
      // no sound for a while: the open phrase ends and the time moves on
      flush(true);
      resetResampler();
      heardMs = Math.max(heardMs, nowMs - durMs);
    }
    fedAt = nowMs;
    if (inRate != rate) {
      rate = inRate;
      resetResampler();
    }
    for (var f = 0; f < frames; f++) {
      var v = 0;
      for (var c = 0; c < channels; c++) {
        v += in[f * channels + c];
      }
      v /= channels;
      var left = OUT_RATE;
      while (left > 0) {
        var take = Math.min(left, rate - filled);
        sum += (long) v * take;
        filled += take;
        left -= take;
        if (filled == rate) {
          sample((short) (sum / rate));
          sum = 0;
          filled = 0;
        }
      }
    }
  }

  // no sound came this time
  public void idle(long nowMs) {
    if (nowMs - fedAt > GAP_MS) {
      flush(true);
    }
  }

  // ms of sound that will never be fed (the worker fell behind, or a muted rest is thrown away)
  public void skip(long ms) {
    flush(true);
    resetResampler();
    heardMs += ms;
  }

  // muted sound moves the clock but never the floor; it ends the open phrase
  public void setMuted(boolean m) {
    if (m && !muted) {
      flush(true);
    }
    muted = m;
  }

  // the clips stop: the phrase being spoken is the last clip
  public void finish() {
    flush(true);
  }

  public long heardMs() {
    return heardMs;
  }

  public int takePeak() {
    var p = (int) Math.round(peak);
    peak = 0;
    return p;
  }

  public int floor() {
    return (int) Math.round(noiseFloor);
  }

  private void resetResampler() {
    sum = 0;
    filled = 0;
    frameLen = 0;
  }

  private void sample(short s) {
    frame[frameLen++] = s;
    if (frameLen == FRAME) {
      frameLen = 0;
      cut();
    }
  }

  private void cut() {
    heardMs += 20;
    if (muted) {
      return;
    }
    var sum2 = 0d;
    for (var s : frame) {
      sum2 += (double) s * s;
    }
    var rms = Math.sqrt(sum2 / FRAME);
    peak = Math.max(peak, rms);
    var loud = rms > Math.max(150, noiseFloor * 2.5);
    if (!loud) {
      noiseFloor = noiseFloor * 0.98 + rms * 0.02;
    }
    if (loud) {
      if (clipLen == 0) {
        startMs = heardMs - 20;
      }
      speechMs += 20;
      silentMs = 0;
    } else if (clipLen > 0) {
      silentMs += 20;
    }
    if (loud || clipLen > 0) {
      System.arraycopy(frame, 0, clip, clipLen, FRAME);
      clipLen += FRAME;
      clipPeak = Math.max(clipPeak, rms);
    }
    flush(false);
  }

  // a phrase ends after 0.6 s of quiet, or at 8 s; a clip with under 0.4 s of speech is dropped
  private void flush(boolean force) {
    if (clipLen == 0) {
      return;
    }
    var ms = (int) (clipLen * 1000L / OUT_RATE);
    if (!force && silentMs < END_QUIET_MS && ms < MAX_MS) {
      return;
    }
    if (speechMs >= MIN_SPEECH_MS) {
      var c = new Clip();
      c.who = who;
      var name = String.format(Locale.US, "%04d-%s.wav", counter.incrementAndGet(), who);
      var f = new File(dir, name);
      c.path = f.getPath();
      c.at = startMs;
      c.ms = ms;
      c.speech = speechMs;
      c.peak = (int) Math.round(clipPeak);
      c.floor = floor();
      c.dropped = droppedMs;
      if (writeWav(f)) {
        droppedMs = 0;
        out.clip(c);
      }
    } else {
      droppedMs += speechMs;
    }
    clipLen = 0;
    silentMs = 0;
    speechMs = 0;
    clipPeak = 0;
  }

  // written under another name first, so a reader never sees half a file
  private boolean writeWav(File f) {
    var n = clipLen * 2;
    var b = ByteBuffer.allocate(44 + n).order(ByteOrder.LITTLE_ENDIAN);
    b.put(new byte[] {'R', 'I', 'F', 'F'}).putInt(36 + n);
    b.put(new byte[] {'W', 'A', 'V', 'E', 'f', 'm', 't', ' '}).putInt(16);
    b.putShort((short) 1).putShort((short) 1); // PCM, mono
    b.putInt(OUT_RATE).putInt(OUT_RATE * 2).putShort((short) 2).putShort((short) 16);
    b.put(new byte[] {'d', 'a', 't', 'a'}).putInt(n);
    for (var i = 0; i < clipLen; i++) {
      b.putShort(clip[i]);
    }
    var tmp = new File(f.getPath() + ".tmp");
    try (var o = new FileOutputStream(tmp)) {
      o.write(b.array());
    } catch (IOException e) {
      return failed(tmp, e.toString());
    }
    return tmp.renameTo(f) || failed(tmp, "rename");
  }

  private boolean failed(File tmp, String why) {
    tmp.delete();
    if (!writeFailed) {
      writeFailed = true;
      out.log("cannot write a clip, dropped: " + why);
    }
    return false;
  }
}
