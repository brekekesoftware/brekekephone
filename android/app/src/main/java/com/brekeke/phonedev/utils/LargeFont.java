package com.brekeke.phonedev.utils;

import android.content.Context;
import android.os.Build;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import com.brekeke.phonedev.R;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// A73: the phone's large font on the native call screen. The same rules as the
// app's pages (src/utils/largeFontRules.ts): no line limit, a single word wider
// than its place gets smaller, and at the normal size nothing changes.
public class LargeFont {
  public static final float LARGE_FROM = 1.05f;
  // call button labels sit in a grid over the End button: they stop growing here
  public static final float BUTTON_MAX = 1.6f;

  // one word: letters up to a space; in Japanese only a katakana run is one
  private static final Pattern WORD =
      Pattern.compile(
          "[\\p{IsKatakana}ー]+|[^\\s\\p{IsHiragana}\\p{IsHan}\\p{IsKatakana}ー]+");

  public static float scale(Context c) {
    return c.getResources().getConfiguration().fontScale;
  }

  public static boolean large(Context c) {
    return scale(c) > LARGE_FROM;
  }

  public static void setSp(TextView t, float sp) {
    t.setTag(R.id.tag_sp, sp);
    t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
  }

  // keep each view's sp once, so a size is never worked out from a size twice
  public static void remember(View v) {
    if (v instanceof TextView && v.getTag(R.id.tag_sp) == null) {
      TextView t = (TextView) v;
      DisplayMetrics m = t.getResources().getDisplayMetrics();
      float sp =
          Build.VERSION.SDK_INT >= 34
              ? TypedValue.deriveDimension(TypedValue.COMPLEX_UNIT_SP, t.getTextSize(), m)
              : t.getTextSize() / m.scaledDensity;
      t.setTag(R.id.tag_sp, Math.round(sp * 2) / 2f);
    }
    if (v instanceof ViewGroup) {
      ViewGroup g = (ViewGroup) v;
      for (int i = 0; i < g.getChildCount(); i++) {
        remember(g.getChildAt(i));
      }
    }
  }

  // the size in px this view should have at the phone's font size
  public static float fullPx(TextView t, float maxScale) {
    float sp = (Float) t.getTag(R.id.tag_sp);
    DisplayMetrics m = t.getResources().getDisplayMetrics();
    float px = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, m);
    return maxScale > 0 ? Math.min(px, sp * m.density * maxScale) : px;
  }

  // lift (large) or put back (normal) a view's line limit
  public static void lines(TextView t, boolean large) {
    Integer max = (Integer) t.getTag(R.id.tag_max_lines);
    if (max == null) {
      max = t.getMaxLines();
      t.setTag(R.id.tag_max_lines, max);
      t.setTag(R.id.tag_ellipsize, t.getEllipsize());
    }
    if (max <= 0 || max == Integer.MAX_VALUE) {
      return;
    }
    // setMaxLines always asks for a new layout, and the call page runs this after
    // each layout: without this check it was laid out again without end
    int want = large ? Integer.MAX_VALUE : max;
    if (t.getMaxLines() != want) {
      t.setMaxLines(want);
    }
    t.setEllipsize(large ? null : (TextUtils.TruncateAt) t.getTag(R.id.tag_ellipsize));
  }

  public static float longestWord(TextView t, float px) {
    android.text.TextPaint p = new android.text.TextPaint(t.getPaint());
    p.setTextSize(px);
    Matcher m = WORD.matcher(t.getText());
    float w = 0;
    while (m.find()) {
      w = Math.max(w, p.measureText(m.group()));
    }
    return w;
  }

  // one word wider than its place gets smaller until it fits; true when the size
  // changed. The place is the parent's width, which never follows the word
  public static boolean fit(TextView t, float maxScale) {
    if (t.getTag(R.id.tag_sp) == null || !(t.getParent() instanceof View)) {
      return false;
    }
    View parent = (View) t.getParent();
    int avail =
        parent.getWidth()
            - parent.getPaddingLeft()
            - parent.getPaddingRight()
            - t.getPaddingLeft()
            - t.getPaddingRight();
    if (avail <= 0 || t.length() == 0) {
      return false;
    }
    float px = fullPx(t, maxScale);
    float word = longestWord(t, px);
    if (word > avail) {
      px = px * avail / word * 0.98f;
    }
    if (Math.abs(t.getTextSize() - px) < 1) {
      return false;
    }
    t.setTextSize(TypedValue.COMPLEX_UNIT_PX, px);
    return true;
  }
}
