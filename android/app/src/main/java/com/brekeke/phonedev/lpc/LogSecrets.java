package com.brekeke.phonedev.lpc;

import java.util.regex.Pattern;

// hides the secret values of a push before it is logged, as src/utils/hideSecrets.ts does
public final class LogSecrets {
  private static final String KEY = "(?:[\\w.]*(?:password|token|credential|secret)|x_auth|auth)";
  // "name":"value"
  private static final Pattern JSON =
      Pattern.compile(
          "(\"" + KEY + "\"\\s*:\\s*\")(?:\\\\.|[^\"\\\\])+", Pattern.CASE_INSENSITIVE);
  // \"name\":\"value\" (json inside a json string)
  private static final Pattern NESTED =
      Pattern.compile(
          "(\\\\+)(\"" + KEY + "\\1\"\\s*:\\s*\\1\")(?:(?!\\1\").)+", Pattern.CASE_INSENSITIVE);
  // the sip token wherever it is
  private static final Pattern BTOKEN =
      Pattern.compile("\\b(btoken )[^\\s\"'\\\\,]+", Pattern.CASE_INSENSITIVE);

  private LogSecrets() {}

  public static String hide(String s) {
    String r = JSON.matcher(s).replaceAll("$1***");
    r = NESTED.matcher(r).replaceAll("$1$2***");
    return BTOKEN.matcher(r).replaceAll("$1***");
  }
}
