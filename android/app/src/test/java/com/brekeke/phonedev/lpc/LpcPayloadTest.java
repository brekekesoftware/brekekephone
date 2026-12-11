package com.brekeke.phonedev.lpc;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.Test;

// Issue #27: with TURN set at the PBX, LPC push calls did not ring (Android 14).
// The payload is URL-safe base64; the old decoder skipped '-' / '_' and broke the JSON.
// Fixture: a push from the issue log (101 calls 102) with TURN fields, secrets replaced.
public class LpcPayloadTest {
  private static String res(String name) throws IOException {
    try (InputStream in = LpcPayloadTest.class.getResourceAsStream("/lpc/" + name)) {
      return new String(in.readAllBytes(), StandardCharsets.UTF_8).trim();
    }
  }

  private static String decode(String data) {
    return new String(LpcPayload.decodeBase64(data), StandardCharsets.UTF_8);
  }

  @Test
  public void turnPushInUrlSafeBase64DecodesToTheSameJson() throws IOException {
    String json = res("turn-push.json");
    String data = res("turn-push.urlsafe.b64");
    // the fixture must hold the chars that broke the old decoder
    assertTrue(data.contains("-") || data.contains("_"));
    assertEquals(json, decode(data));
  }

  @Test
  public void standardAlphabetPaddedOrNotStillDecodes() throws IOException {
    String json = res("turn-push.json");
    byte[] raw = json.getBytes(StandardCharsets.UTF_8);
    assertEquals(json, decode(Base64.getEncoder().encodeToString(raw)));
    assertEquals(json, decode(Base64.getEncoder().withoutPadding().encodeToString(raw)));
    assertEquals(json, decode(Base64.getMimeEncoder().encodeToString(raw)));
  }

  @Test
  public void everyByteValueRoundTripsInBothAlphabets() {
    byte[] raw = new byte[256];
    for (int i = 0; i < raw.length; i++) {
      raw[i] = (byte) i;
    }
    String url = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    assertTrue(url.contains("-") && url.contains("_"));
    assertEquals(
        Base64.getEncoder().encodeToString(raw),
        Base64.getEncoder().encodeToString(LpcPayload.decodeBase64(url)));
  }

  @Test
  public void notBase64FailsLoudlyInsteadOfDecodingWrong() {
    assertThrows(IllegalArgumentException.class, () -> LpcPayload.decodeBase64("ab$c"));
    assertThrows(IllegalArgumentException.class, () -> LpcPayload.decodeBase64(null));
  }
}
