package com.brekeke.phonedev.utils;

import android.text.TextUtils;
import android.view.LayoutInflater;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.brekeke.phonedev.R;

// utils to show toasts with level colors
// only used in incoming call activity

public class Toast {
  public enum Type {
    SUCCESS,
    ERROR,
    WARNING,
    INFO
  }

  private static int duration = 5000;

  // ==========================================================================
  // show with native type Type

  public static void show(LinearLayout container, String m, String d, Type t) {
    var h = Ctx.h();
    h.post(
        () -> {
          try {
            var v = LayoutInflater.from(container.getContext()).inflate(R.layout.toast, container, false);
            // design .toast: dark box, white words; an error or warning adds the warn icon
            v.findViewById(R.id.toast_icon)
                .setVisibility(t == Type.ERROR || t == Type.WARNING ? View.VISIBLE : View.GONE);
            var mv = (TextView) v.findViewById(R.id.toast_message);
            mv.setText(m);
            var dv = (TextView) v.findViewById(R.id.toast_detail);
            // A73: with a large font the whole message is shown
            var large = LargeFont.large(container.getContext());
            LargeFont.lines(mv, large);
            LargeFont.lines(dv, large);
            if (!TextUtils.isEmpty(d)) {
              dv.setText(d);
              dv.setVisibility(View.VISIBLE);
            } else {
              dv.setVisibility(View.GONE);
            }
            container.addView(v, 0);
            h.postDelayed(
                () -> {
                  try {
                    container.removeView(v);
                  } catch (Exception e) {
                  }
                },
                duration);
          } catch (Exception e) {
          }
        });
  }

  // ==========================================================================
  // show with string type from rn

  public static void show(LinearLayout container, String m, String d, String t) {
    show(container, m, d, type(t));
  }

  private static Type type(String t) {
    switch (t.toLowerCase()) {
      case "success":
        return Toast.Type.SUCCESS;
      case "error":
        return Toast.Type.ERROR;
      case "warning":
        return Toast.Type.WARNING;
      case "info":
        return Toast.Type.INFO;
      default:
        return Toast.Type.INFO;
    }
  }
}
