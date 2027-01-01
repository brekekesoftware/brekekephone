package com.brekeke.phonedev

import android.app.Activity
import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import android.util.Log
import com.brekeke.phonedev.ai.CallAudioTap
import com.brekeke.phonedev.utils.Ctx
import com.brekeke.phonedev.utils.Emitter
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlags
import com.facebook.react.internal.featureflags.ReactNativeNewArchitectureFeatureFlagsDefaults

class MainApplication : Application(), ReactApplication {
  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList = PackageList(this).packages.apply { add(BrekekeUtilsReactPackage()) },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // before React makes WebRTCModule: our audio module, for the AI's call clips
    CallAudioTap.install(this)
    registerDesignFonts()
    loadReactNative(this)
    // preallocation can skip a view's Create, then Fabric crashes with "addViewAt: failed to insert view"
    ReactNativeFeatureFlags.dangerouslyForceOverride(
        object : ReactNativeNewArchitectureFeatureFlagsDefaults() {
            override fun disableViewPreallocationAndroid(): Boolean = true
        })
    Ctx.wakeFromMainRn(this)
    registerAppVisibilityCallbacks()
  }

  // the design fonts, under the same names as the fontIos tokens in themeStore.ts,
  // so RnText's fontFamily finds them (fontWeight picks the 400/500/700 file)
  private fun registerDesignFonts() {
    val t0 = System.currentTimeMillis()
    val fonts = listOf(
      "Noto Sans JP" to R.font.noto_sans_jp,
      "Rounded Mplus 1c" to R.font.mplus_rounded_1c,
      "Zen Kaku Gothic New" to R.font.zen_kaku_gothic_new,
    )
    for ((name, res) in fonts) {
      try {
        ReactFontManager.getInstance().addCustomFont(this, name, res)
        Log.i("BrekekeFonts", "$name ok")
      } catch (e: Throwable) {
        Log.w("BrekekeFonts", "$name failed $e")
      }
    }
    Log.i("BrekekeFonts", "registered in ${System.currentTimeMillis() - t0} ms")
  }

  // AppState in js only tracks MainActivity, but a fullscreen call is shown by
  // IncomingCallActivity, so AppState is already "background" during a call and
  // pressing home emits no transition. Count started activities instead to know
  // when the app is really not visible. Started/stopped and not resumed/paused:
  // on an A -> B transition B.onStart runs before A.onStop, so the count never
  // dips to 0 and there is no spurious hide on every activity switch
  private fun registerAppVisibilityCallbacks() {
    registerActivityLifecycleCallbacks(
        object : ActivityLifecycleCallbacks {
          private var started = 0

          override fun onActivityStarted(a: Activity) {
            if (++started == 1) {
              Emitter.emit("appVisibility", "1")
            }
          }

          override fun onActivityStopped(a: Activity) {
            if (--started == 0) {
              Emitter.emit("appVisibility", "0")
            }
          }

          override fun onActivityCreated(a: Activity, b: Bundle?) {}

          override fun onActivityResumed(a: Activity) {}

          override fun onActivityPaused(a: Activity) {}

          override fun onActivitySaveInstanceState(a: Activity, b: Bundle) {}

          override fun onActivityDestroyed(a: Activity) {}
        })
  }

  override fun registerReceiver(receiver: BroadcastReceiver?, filter: IntentFilter): Intent? {
    return if (Build.VERSION.SDK_INT >= 34 && applicationInfo.targetSdkVersion >= 34) {
      super.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
    } else {
      super.registerReceiver(receiver, filter)
    }
  }
}
