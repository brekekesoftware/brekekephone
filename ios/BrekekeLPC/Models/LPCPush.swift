import Foundation
import UserNotifications

/// A message of the local push server is a call or a chat notice.
/// The extension may report only a call to iOS: iOS kills an app which is woken for an incoming call
/// and reports none, so a chat notice is shown from here.
enum LPCPush {
  static func isCall(_ payload: [AnyHashable: Any]) -> Bool {
    payload["x_pn-id"] is String
  }

  static func chatTitle(_ payload: [AnyHashable: Any]) -> String {
    let body = payload["body"] as? String ?? ""
    if let re = try? NSRegularExpression(pattern: "from (.*?):(.*?)$"),
       let m = re.firstMatch(in: body, range: NSRange(body.startIndex..., in: body)),
       let from = Range(m.range(at: 1), in: body) {
      return String(body[from])
    }
    return payload["senderUserName"] as? String ?? "UC message"
  }

  static func showChat(_ payload: [AnyHashable: Any],
                       done: @escaping (Error?) -> Void) {
    let content = UNMutableNotificationContent()
    content.title = chatTitle(payload)
    content.body = payload["body"] as? String ?? ""
    content.sound = .default
    content.userInfo = payload
    let trigger = UNTimeIntervalNotificationTrigger(
      timeInterval: 2.0,
      repeats: false
    )
    let request = UNNotificationRequest(
      identifier: UUID().uuidString,
      content: content,
      trigger: trigger
    )
    UNUserNotificationCenter.current().add(request, withCompletionHandler: done)
  }
}
