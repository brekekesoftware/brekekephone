package com.brekeke.phonedev.utils;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import androidx.core.content.ContextCompat;
import com.brekeke.phonedev.R;

// the caller's initials in a grey disc, like a person with no photo (boards call-photo-failed,
// call-video-held); the letters follow src/utils/monogram.ts
public class Initials {
  // 'Misaki Tanaka' = MT, 'Company, Taro Yamada' = TY, '山田' = 山; a number has none
  public static String of(String full) {
    if (full == null) {
      return "";
    }
    full = full.trim();
    if (full.isEmpty() || full.matches("[\\d\\s+*#-]+")) {
      return "";
    }
    String person = full.substring(full.lastIndexOf(',') + 1).trim();
    String name = person.matches("(?s).*\\S\\s+\\S.*") ? person : full;
    if (name.matches("(?s)[A-Za-z].*")) {
      StringBuilder b = new StringBuilder();
      String[] words = name.split("\\s+");
      for (int i = 0; i < words.length && i < 2; i++) {
        if (!words[i].isEmpty()) {
          b.append(words[i].charAt(0));
        }
      }
      return b.toString().toUpperCase();
    }
    return name.substring(0, name.offsetByCodePoints(0, 1));
  }

  // used as the Glide error picture: the photo did not load, the disc shows the initials
  public static Drawable drawable(Context ctx, String name) {
    return new Disc(
        ContextCompat.getColor(ctx, R.color.call_surface),
        ContextCompat.getColor(ctx, R.color.call_text2),
        of(name));
  }

  private static class Disc extends Drawable {
    private final Paint bg = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint fg = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final String text;

    Disc(int bgColor, int fgColor, String text) {
      this.text = text;
      bg.setColor(bgColor);
      fg.setColor(fgColor);
      fg.setTypeface(Typeface.DEFAULT_BOLD);
      fg.setTextAlign(Paint.Align.CENTER);
    }

    @Override
    public void draw(Canvas c) {
      Rect b = getBounds();
      float r = Math.min(b.width(), b.height()) / 2f;
      if (r <= 0) {
        return;
      }
      float cx = b.exactCenterX();
      float cy = b.exactCenterY();
      c.drawCircle(cx, cy, r, bg);
      if (text.isEmpty()) {
        return;
      }
      fg.setTextSize(r * 0.72f);
      Paint.FontMetrics fm = fg.getFontMetrics();
      c.drawText(text, cx, cy - (fm.ascent + fm.descent) / 2f, fg);
    }

    @Override
    public void setAlpha(int alpha) {
      bg.setAlpha(alpha);
      fg.setAlpha(alpha);
    }

    @Override
    public void setColorFilter(ColorFilter cf) {
      bg.setColorFilter(cf);
      fg.setColorFilter(cf);
    }

    @Override
    public int getOpacity() {
      return PixelFormat.TRANSLUCENT;
    }
  }
}
