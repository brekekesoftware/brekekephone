import AVFoundation
import Combine
import CoreText
import Foundation
import SwiftUI
import UIKit

@UIApplicationMain
class AppDelegate: NSObject, UIApplicationDelegate, PKPushRegistryDelegate,
  UNUserNotificationCenterDelegate, ObservableObject {
  override init() {
    super.init()
    BrekekeLPCManager.shared.initialize()
  }

  var window: UIWindow?
  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  func application(
    _: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication
      .LaunchOptionsKey: Any]?
  ) -> Bool {
    registerAssetFonts()
    // the VoIP registry must exist before a local push reports a call: iOS then counts
    // that report, and the VoIP push of the same call can only update it
    RNVoipPushNotificationManager.voipRegistration()
    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()
    reactNativeDelegate = delegate
    reactNativeFactory = factory
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "BrekekePhone",
      in: window,
      launchOptions: launchOptions
    )
    UNUserNotificationCenter.current().delegate = self
    return true
  }

  /// Wa Modern font (Zen Kaku Gothic New), kept as data sets in
  /// Images.xcassets and registered here, so it needs no project file entry
  func registerAssetFonts() {
    for name in [
      "ZenKakuGothicNew-Regular",
      "ZenKakuGothicNew-Medium",
      "ZenKakuGothicNew-Bold",
      // Brekeke style: the design's Noto Sans JP, Latin and Japanese
      "NotoSansJP-Regular",
      "NotoSansJP-Medium",
      "NotoSansJP-Bold",
    ] {
      guard let asset = NSDataAsset(name: name),
            let provider = CGDataProvider(data: asset.data as CFData),
            let font = CGFont(provider)
      else {
        print("registerAssetFonts: missing \(name)")
        continue
      }
      var error: Unmanaged<CFError>?
      if !CTFontManagerRegisterGraphicsFont(font, &error) {
        print("registerAssetFonts: \(name) not registered")
      }
    }
  }

  /// deep links
  func application(
    _ application: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return RCTLinkingManager
      .application(application,
                   open: url as URL,
                   options: options)
  }

  func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    // universal links
    RCTLinkingManager.application(application,
                                  continue: userActivity,
                                  restorationHandler: restorationHandler)
    // react-native-callkeep
    RNCallKeep.application(application,
                           continue: userActivity,
                           restorationHandler: restorationHandler)
    return true
  }

  /// react-native-voip-push-notification add PushKit delegate method
  func pushRegistry(
    _: PKPushRegistry,
    didUpdate credentials: PKPushCredentials,
    for type: PKPushType
  ) {
    RNVoipPushNotificationManager.didUpdate(credentials,
                                            forType:
                                            (type as NSString) as String)
  }

  func pushRegistry(_: PKPushRegistry,
                    didInvalidatePushTokenFor _: PKPushType) {
    // TODO:
  }

  func pushRegistry(
    _: PKPushRegistry,
    didReceiveIncomingPushWith payload: PKPushPayload,
    for type: PKPushType,
    completion: @escaping () -> Void
  ) {
    let uuid: String! = NSUUID().uuidString.uppercased()
    // --- only required if we want to call `completion()` on the js side
    // [RNVoipPushNotificationManager
    //     addCompletionHandler:uuid
    //        completionHandler:completion];
    RNVoipPushNotificationManager
      .didReceiveIncomingPush(with: payload,
                              forType: (type as NSString) as String,
                              callkeepUuid: uuid)

    // config RNCallKeep
    AppDelegate.reportNewIncomingCall(
      uuid: uuid,
      payload: payload.dictionaryPayload,
      handler: completion
    )
    // --- don't need to call this if we do on the js side
    // --- already add completion in above reportNewIncomingCall
    // completion();
  }

  /// https://developer.apple.com/documentation/uikit/uiapplicationdelegate/1622930-application?language=objc
  func application(
    _: UIApplication,
    didRegister notificationSettings: UIUserNotificationSettings
  ) {
    RNCPushNotificationIOS.didRegister(notificationSettings)
  }

  func application(_: UIApplication,
                   didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
    RNCPushNotificationIOS
      .didRegisterForRemoteNotifications(withDeviceToken: deviceToken as Data?)
  }

  func application(_: UIApplication,
                   didFailToRegisterForRemoteNotificationsWithError error: Error) {
    RNCPushNotificationIOS
      .didFailToRegisterForRemoteNotificationsWithError(error)
  }

  func application(
    _: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler _: @escaping (
      UIBackgroundFetchResult
    )
      -> Void
  ) {
    RNCPushNotificationIOS.didReceiveRemoteNotification(
      userInfo as? [AnyHashable: Any],
      fetchCompletionHandler: { (_: UIBackgroundFetchResult) in
        // empty handler to fix error:
        // "There is no completion handler with notification id"
      }
    )
  }

  /// process the user's response to a delivered notification
  func userNotificationCenter(
    _: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: () -> Void
  ) {
    RNCPushNotificationIOS.didReceive(response)
    completionHandler()
  }

  /// manage notifications while app is in the foreground
  func userNotificationCenter(
    _: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: (UNNotificationPresentationOptions)
      -> Void
  ) {
    let userInfo: NSDictionary! = notification.request.content
      .userInfo as NSDictionary
    RNCPushNotificationIOS.didReceiveRemoteNotification(
      userInfo as? [AnyHashable: Any],
      fetchCompletionHandler: { _ in UIBackgroundFetchResult.self
        // empty handler to fix error:
        // "There is no completion handler with notification id"
      }
    )
    // 'alert' was deprecated in iOS 14.0 instead by banner
    completionHandler([.sound, .badge, .banner])
  }

  static func reportNewIncomingCall(
    uuid: String,
    payload: [AnyHashable: Any],
    handler: (() -> Void)?
  ) {
    let from: String! = PN.callerName(payload)
    // ringtone
    let ringtoneName = PN.ringtone(payload) ?? ""
    let username = PN.username(payload) ?? ""
    let tenant = PN.tenant(payload) ?? ""
    let host = PN.host(payload) ?? ""
    let port = PN.port(payload) ?? ""
    let name: String! = from
    RNCallKeep.reportNewIncomingCall(uuid,
                                     handle: from,
                                     handleType: "generic",
                                     hasVideo: false,
                                     localizedCallerName: name,
                                     supportsHolding: true,
                                     supportsDTMF: true,
                                     supportsGrouping: false,
                                     supportsUngrouping: false,
                                     fromPushKit: true,
                                     payload: payload,
                                     withCompletionHandler: handler,
                                     ringtone: RingtoneUtils.getRingtone(
                                       ringtone: ringtoneName,
                                       username: username,
                                       tenant: tenant,
                                       host: host,
                                       port: port
                                     ))
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for _: RCTBridge) -> URL? {
    bundleURL()
  }

  override func bundleURL() -> URL? {
    #if DEBUG
      RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
    #else
      Bundle.main.url(forResource: "main", withExtension: "jsbundle")
    #endif
  }

  override func customize(_ rootView: RCTRootView) {
    super.customize(rootView)
    RNBootSplash.initWithStoryboard("LaunchScreen", rootView: rootView)
  }
}
