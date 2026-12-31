import Foundation
import os.log

@available(macOSApplicationExtension 11.0, *)
public class Logger {
  public enum Subsystem: String {
    case general
    case networking
    case heartbeat
    case callKit
  }

  private var prependString: String
  private var logger: os.Logger

  public init(prependString: String, subsystem: Subsystem) {
    self.prependString = prependString
    logger = os.Logger(
      subsystem: Settings.bundleIdentifier + ".lpc." + subsystem.rawValue,
      category: "Debug"
    )
  }

  // `message` is a step name or an error code and is readable in the iOS system log.
  // A name, number, chat text, token or setting goes in `value`: the system log shows <private>.
  public func log(_ message: String, value: Any? = nil) {
    let prependString = prependString
    guard let value = value
    else {
      logger
        .log("\(prependString, privacy: .public): \(message, privacy: .public)")
      return
    }
    let text = String(describing: value)
    logger
      .log(
        "\(prependString, privacy: .public): \(message, privacy: .public) \(text, privacy: .private)"
      )
  }

  // Domain and code of an error and of the error inside it. The description of an error
  // is not used: it can hold the value that failed.
  public static func code(_ error: Error) -> String {
    let e = error as NSError
    let inner = e.userInfo[NSUnderlyingErrorKey] as? Error
      ?? Mirror(reflecting: error).children.lazy
      .compactMap { $0.value as? Error }.first
    return "\(e.domain) \(e.code)" + (inner.map { " (\(code($0)))" } ?? "")
  }
}
