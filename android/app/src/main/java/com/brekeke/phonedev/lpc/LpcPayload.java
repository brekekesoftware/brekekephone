package com.brekeke.phonedev.lpc;

import java.util.Base64;

/** Decodes LPC base64 in both alphabets; android.util.Base64 skipped '-'/'_' (#27). */
public final class LpcPayload {
  private LpcPayload() {}

  /** @throws IllegalArgumentException when the data is not base64 */
  public static byte[] decodeBase64(String data) {
    if (data == null) {
      throw new IllegalArgumentException("LPC payload data is null");
    }
    // drop line breaks / spaces (MIME style wrapping), then one alphabet
    String s = data.replaceAll("\\s", "").replace('-', '+').replace('_', '/');
    // java.util.Base64 accepts data with or without '=' padding
    return Base64.getDecoder().decode(s);
  }
}
