import Foundation
import UserNotifications

/// A message of the local push server is a call or a chat notice.
/// The extension may report only a call to iOS: iOS kills an app which is woken for an incoming call
/// and reports none, so a chat notice is shown from here.
enum LPCPush {
  static func isCall(_ payload: [AnyHashable: Any]) -> Bool {
    payload["x_pn-id"] is String
  }

  /// board app-notify: title = sender, body = the text only (the server sends 'from X: text')
  static func chatNotice(_ payload: [AnyHashable: Any]) -> (title: String, body: String) {
    let body = payload["body"] as? String ?? ""
    var title = payload["senderUserName"] as? String ?? "UC message"
    var text = body
    if let re = try? NSRegularExpression(pattern: "from (.*?):(.*?)$"),
       let m = re.firstMatch(in: body, range: NSRange(body.startIndex..., in: body)),
       let from = Range(m.range(at: 1), in: body),
       let rest = Range(m.range(at: 2), in: body) {
      title = String(body[from])
      let t = body[rest].trimmingCharacters(in: .whitespaces)
      if !t.isEmpty {
        text = t
      }
    }
    return (title, text)
  }

  static func showChat(_ payload: [AnyHashable: Any],
                       done: @escaping (Error?) -> Void) {
    let content = UNMutableNotificationContent()
    let notice = chatNotice(payload)
    content.title = notice.title
    content.body = notice.body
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
