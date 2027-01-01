package com.brekeke.phonedev;

import com.brekeke.phonedev.ai.BrekekeAiAudio;
import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;
import java.util.HashMap;

class BrekekeUtilsReactPackage extends BaseReactPackage {
  @Override
  public NativeModule getModule(String name, ReactApplicationContext ctx) {
    if (NativeBrekekeUtilsSpec.NAME.equals(name)) {
      return new BrekekeUtils(ctx);
    }
    if (BrekekeLocalNetwork.NAME.equals(name)) {
      return new BrekekeLocalNetwork(ctx);
    }
    if (BrekekeAiAudio.NAME.equals(name)) {
      return new BrekekeAiAudio(ctx);
    }
    return null;
  }

  @Override
  public ReactModuleInfoProvider getReactModuleInfoProvider() {
    return () -> {
      var m = new HashMap<String, ReactModuleInfo>();
      m.put(
          NativeBrekekeUtilsSpec.NAME,
          new ReactModuleInfo(
              NativeBrekekeUtilsSpec.NAME,
              BrekekeUtils.class.getName(),
              false,
              false,
              false,
              true));
      // not a turbo module: no codegen spec, loaded through the interop layer
      m.put(
          BrekekeLocalNetwork.NAME,
          new ReactModuleInfo(
              BrekekeLocalNetwork.NAME,
              BrekekeLocalNetwork.class.getName(),
              false,
              false,
              false,
              false));
      m.put(
          BrekekeAiAudio.NAME,
          new ReactModuleInfo(
              BrekekeAiAudio.NAME,
              BrekekeAiAudio.class.getName(),
              false,
              false,
              false,
              false));
      return m;
    };
  }
}