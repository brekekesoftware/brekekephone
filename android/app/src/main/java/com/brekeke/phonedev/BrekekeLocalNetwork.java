package com.brekeke.phonedev;

import com.brekeke.phonedev.utils.Ctx;
import com.brekeke.phonedev.utils.LocalNetwork;
import com.brekeke.phonedev.utils.Perm;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

// Android 17 local network permission for js (src/utils/localNetwork.ts), a module of its own so
// the codegen spec of BrekekeUtils stays as it is
public class BrekekeLocalNetwork extends ReactContextBaseJavaModule {
  public static final String NAME = "BrekekeLocalNetwork";

  BrekekeLocalNetwork(ReactApplicationContext ctx) {
    super(ctx);
  }

  @Override
  public String getName() {
    return NAME;
  }

  // "not-needed": Android does not ask (before Android 17, target below 37, or not a LAN host)
  @ReactMethod
  public void check(String host, Promise p) {
    var ctx = Ctx.app();
    if (!LocalNetwork.enforced(ctx) || !LocalNetwork.isLanHost(host)) {
      p.resolve("not-needed");
      return;
    }
    p.resolve(LocalNetwork.allowed(ctx) ? "allowed" : "denied");
  }

  // shows the Android dialog, or the app's permission page after a "don't ask again"
  @ReactMethod
  public void request(Promise p) {
    Perm.request(Perm.LocalNetwork, p);
  }

  @ReactMethod
  public void openSettings() {
    LocalNetwork.openSettings(Ctx.app());
  }
}
