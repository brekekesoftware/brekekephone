package com.brekeke.phonedev.ai;

import java.nio.ByteBuffer;

// 16-bit samples from one sound thread (the writer) to the clip worker (the reader). No lock: the
// samples are written first, then the total count, which only grows. No Android imports: JVM tests.
public final class ClipRing {
  private final short[] buf;
  // the writer may be part way through its next chunk: the reader stays this far off the old end
  private final int margin;
  private volatile long written;
  private long read;
  private long lost;
  // of the last sound, set by the writer; read by the worker
  public volatile int rate = 48000;
  public volatile int channels = 1;

  public ClipRing(int capacity) {
    buf = new short[capacity];
    margin = capacity / 8;
  }

  // writer: 16-bit samples in b's byte order, from its position; b's position does not move
  public void push(ByteBuffer b, int bytes) {
    var w = written;
    var from = b.position();
    var n = Math.max(0, Math.min(bytes, b.limit() - from)) / 2;
    for (var i = 0; i < n; i++) {
      buf[(int) ((w + i) % buf.length)] = b.getShort(from + 2 * i);
    }
    written = w + n;
  }

  // writer: silence, so the clock goes on (muted mic)
  public void pushZeros(int n) {
    var w = written;
    for (var i = 0; i < n; i++) {
      buf[(int) ((w + i) % buf.length)] = 0;
    }
    written = w + n;
  }

  // reader: up to into.length samples, whole frames of `channels`
  public int read(short[] into) {
    var ch = Math.max(1, channels);
    var w = written;
    if (w - read > buf.length - margin) {
      // too far behind: the oldest samples are gone
      var to = w - (buf.length - 2 * margin);
      to += (ch - to % ch) % ch;
      lost += to - read;
      read = to;
    }
    var n = (int) Math.min(into.length, w - read);
    n -= n % ch;
    for (var i = 0; i < n; i++) {
      into[i] = buf[(int) ((read + i) % buf.length)];
    }
    if (written - read > buf.length - margin) {
      return 0; // overwritten while copying: the next read skips
    }
    read += n;
    return n;
  }

  // reader: samples skipped since the last ask
  public long takeLost() {
    var n = lost;
    lost = 0;
    return n;
  }

  // reader: forget what is not read yet; returns how many samples that was
  public long clear() {
    var w = written;
    var n = w - read;
    read = w;
    lost = 0;
    return n;
  }
}
