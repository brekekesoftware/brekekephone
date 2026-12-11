package com.brekeke.phonedev.lpc;

import java.util.Base64;

/**
 * Decodes the base64 data of an LPC push frame. Pure Java so a JVM unit test can run it.
 *
 * <p>The Brekeke PBX sends URL-safe base64 ('-' and '_'); other versions may send the standard
 * alphabet ('+' and '/'). android.util.Base64 with the standard alphabet does NOT fail on '-' or
 * '_': it silently skips them, so every byte after the first such char shifts and the JSON breaks
 * ("Unterminated string", issue #27, seen once TURN settings made the push longer). Map both
 * alphabets to one and decode strictly, so a bad payload fails loudly instead of decoding wrong.
 */
public final class LpcPayload {
  private LpcPayload() {}

  /**
   * @return the decoded bytes
   * @throws IllegalArgumentException when the data is not base64 in either alphabet
   */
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
