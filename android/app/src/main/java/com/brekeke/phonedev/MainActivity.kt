package com.brekeke.phonedev

import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.NonNull
import com.brekeke.phonedev.utils.Ctx
import com.brekeke.phonedev.lpc.BrekekeLpcService
import com.brekeke.phonedev.utils.Emitter
import com.brekeke.phonedev.utils.LocalNetwork
import com.brekeke.phonedev.utils.Perm
import com.brekeke.phonedev.utils.Ringtone
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.bridge.LifecycleEventListener
import com.wix.reactnativenotifications.core.NotificationIntentAdapter
import io.wazo.callkeep.RNCallKeepModule

class MainActivity : ReactActivity() {
  // ==========================================================================
  // set/unset BrekekeUtils.main
  override fun onStart() {
    BrekekeUtils.main = this
    super.onStart()
  }

  override fun onResume() {
    super.onResume()
    // permissions
    Perm.resolve()
    // back from the app's permission page: connect LPC if the local network is allowed now
    BrekekeLpcService.onLocalNetworkMaybeChanged()
    // call history
    // TODO: temporary disabled
    if (true) return
    val b = intent.extras ?: return
    val phone = b.getString("extra_phone")
    if (phone.isNullOrEmpty()) return
    intent.removeExtra("extra_phone")
    handleMakeCall(phone)
  }

  // large font: the manifest keeps this activity on a font change, and React Native reads the new
  // scale only on a resume. A change while the app is in front (quick settings) is told to it here.
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    val deviceInfo = (application as MainApplication).reactHost.currentReactContext?.getNativeModule("DeviceInfo")
    (deviceInfo as? LifecycleEventListener)?.onHostResume()
  }

  override fun onDestroy() {
    BrekekeUtils.main = null
    BrekekeUtils.dialerCheckState = DialerCheckState.IDLE
    Ringtone.stop()
    Emitter.emit("onDestroyMainActivity", "")
    super.onDestroy()
  }

  // ==========================================================================
  // check if notification pressed
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // RN 0.87 removed StatusBar backgroundColor, which used to replace the green splash bar
    window.statusBarColor = getColor(R.color.white_darken)
    if (BrekekeUtils.main == null) {
      BrekekeUtils.main = this
    }
    // handle default dialer
    BrekekeUtils.defaultDialerLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
          checkSetDefaultDialerResult(result.resultCode)
        }

    if (isOpenedFromLauncherIcon(intent)) {
      BrekekeUtils.checkDefaultDialer()
    }
    // handle call from other app
    handleIntent(intent)
  }

  private fun isOpenedFromLauncherIcon(intent: Intent?): Boolean {
    return intent?.action == Intent.ACTION_MAIN &&
        intent.categories?.contains(Intent.CATEGORY_LAUNCHER) == true
  }

  // ==========================================================================
  // stop ringtone on any press and custom back btn handler
  override fun dispatchKeyEvent(e: KeyEvent): Boolean {
    val k = e.keyCode
    val a = e.action
    Emitter.debug("MainActivity.onKeyDown k=$k a=$a")
    Ringtone.stop()
    if (k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_SOFT_LEFT) {
      if (a == KeyEvent.ACTION_DOWN) {
        Emitter.emit("onBackPressed", "")
      }
      return true
    }
    return super.dispatchKeyEvent(e)
  }

  // ==========================================================================
  // react-native config
  override fun getMainComponentName(): String = "BrekekePhone"

  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return object : ReactActivityDelegate(this, mainComponentName) {
      override fun isFabricEnabled(): Boolean = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    // super already sent this tap to js; kept, onStart sends it again after the call screen closes (PNMA-011)
    setIntent(if (NotificationIntentAdapter.canHandleIntent(intent)) Intent() else intent)
    // handle call from other app
    handleIntent(intent)
  }

  override fun onRequestPermissionsResult(
      requestCode: Int,
      @NonNull permissions: Array<String>,
      @NonNull grantResults: IntArray,
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    when (requestCode) {
      RNCallKeepModule.REQUEST_READ_PHONE_STATE ->
          RNCallKeepModule.onRequestPermissionsResult(requestCode, permissions, grantResults)
      LocalNetwork.REQUEST_CODE -> BrekekeLpcService.onLocalNetworkMaybeChanged()
    }
  }

  // ==========================================================================
  // handle call from other app
  private fun handleIntent(intent: Intent) {
    // "Allow" in the local network notification of the LPC service
    if (intent.getBooleanExtra(LocalNetwork.EXTRA_ASK, false)) {
      intent.removeExtra(LocalNetwork.EXTRA_ASK)
      LocalNetwork.request(this)
      return
    }
    if (Intent.ACTION_VIEW == intent.action || intent.hasCategory(Intent.CATEGORY_BROWSABLE)) {
      val data: Uri? = intent.data
      if (data == null || data.scheme != "tel") return
      val phoneNumber = data.schemeSpecificPart
      if (phoneNumber.isNullOrEmpty()) return
      handleMakeCall(phoneNumber)
    }
  }

  private fun handleMakeCall(phone: String) {
    if (Emitter.emit("makeCall", phone)) {
      return
    }
    var h = Ctx.h()
    h.postDelayed({ Emitter.emit("makeCall", phone) }, 5000)
  }

  private fun checkSetDefaultDialerResult(resultCode: Int) {
    when (resultCode) {
      RESULT_CANCELED ->
          BrekekeUtils.resultDefaultDialer("Permission to set default phone app was canceled")
      RESULT_OK -> BrekekeUtils.resultDefaultDialer("Default dialer set successfully")
    }
  }
}
