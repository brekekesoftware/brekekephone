import AVFoundation
import CryptoKit

struct RingtonePicker: Codable {
  let ringtonePicker: [String: Bool]
}

public class RingtoneUtils {
  static let staticRingtones: [String] = ["incallmanager_ringtone"]
  static let defaultRingtone: String = staticRingtones.first! + defaultFormat
  static let defaultFormat = ".mp3"
  static var audioPlayer: AVAudioPlayer?
  private static var downloadingFiles = Set<String>()

  /// get ringtone from account
  @objc static func getRingtone(
    ringtone: String,
    username: String,
    tenant: String,
    host: String,
    port: String
  ) -> String {
    let r = _validate(ringtone: ringtone)
    if r != "" {
      return r
    }
    return getRingtone(
      username: username,
      tenant: tenant,
      host: host,
      port: port
    )
  }

  @objc static func getRingtone(
    username: String,
    tenant: String,
    host: String,
    port: String
  ) -> String {
    if let a = AccountUtils.find(
      username: username,
      tenant: tenant,
      host: host,
      port: port
    ) {
      var r = _validate(ringtone: a.ringtone ?? "")
      if !r.isEmpty {
        return r
      }
      r = _validate(ringtone: a.pbxRingtone ?? "")
      if !r.isEmpty {
        return r
      }
    }
    return defaultRingtone
  }

  /// validate
  @objc static func _validate(ringtone: String) -> String {
    if ringtone.isEmpty {
      return ""
    }
    if _systemDefault(r: ringtone) {
      return ringtone
    }
    if _static(r: ringtone) {
      return ringtone + defaultFormat
    }
    // https and file picker
    if let url = getSavedRingtonePath(from: ringtone) {
      return url.absoluteString
    }
    return ""
  }

  @objc static func https(r: String) -> Bool {
    return r.starts(with: "https://")
  }

  static func _static(r: String) -> Bool {
    return staticRingtones.contains(r)
  }

  static func _systemDefault(r: String) -> Bool {
    return r == "--"
  }

  static func _audio(r: String) -> Bool {
    return r.lowercased().hasSuffix(".mp3")
  }

  /// handle save file to local
  static func downloadAndSaveRingtone(
    from urlString: String,
    fileName: String,
    completion: @escaping (Bool) -> Void
  ) {
    guard let remoteURL = URL(string: urlString) else {
      completion(false)
      return
    }

    let task = URLSession.shared
      .downloadTask(with: remoteURL) { location, response, error in
        guard let location = location, error == nil,
          let http = response as? HTTPURLResponse,
          (200..<300).contains(http.statusCode),
          // a 200 HTML "not found" page must not be saved as the ringtone;
          // only text/* is refused: mp3 often comes as octet-stream
          http.mimeType?.lowercased().hasPrefix("text/") != true
        else {
          completion(false)
          return
        }
        let destinationURL = getDestinationURL(for: fileName)

        try? FileManager.default.removeItem(at: destinationURL)

        do {
          try FileManager.default.moveItem(at: location, to: destinationURL)
          completion(true)
        } catch {
          completion(false)
        }
      }.resume()
  }

  static func getSavedRingtonePath(from u: String) -> URL? {
    var fileName = u + defaultFormat
    if https(r: u) {
      if !_audio(r: u) {
        return nil
      }
      guard let url = URL(string: u) else { return nil }
      fileName = hashFileName(from: url)
    }
    let fileURL = getDestinationURL(for: fileName)
    if FileManager.default.fileExists(atPath: fileURL.path) {
      return fileURL
    }
    if downloadingFiles.contains(fileName) {
      return nil
    }
    downloadingFiles.insert(fileName)
    downloadAndSaveRingtone(from: u, fileName: fileName) {
      _ in DispatchQueue.main.async {
        downloadingFiles.remove(fileName)
      }
    }
    return nil
  }

  static func getDestinationURL(for fileName: String) -> URL {
    // use the `Ringtones` folder name to sync with the
    // @react-native-documents/picker library patch
    let doc = FileManager.default.urls(
      for: .documentDirectory,
      in: .userDomainMask
    ).first!.appendingPathComponent("Ringtones")
    if !FileManager.default.fileExists(atPath: doc.path) {
      try? FileManager.default.createDirectory(
        at: doc,
        withIntermediateDirectories: true,
        attributes: nil
      )
    }
    return doc.appendingPathComponent(fileName)
  }

  /// ringtone from picker
  static func getRingtonePicker() -> [String] {
    var results: [String] = []
    if let a = Storage.read(),
       let p = a.toModel(RingtonePicker.self) {
      for item in p.ringtonePicker {
        if checkPickerExist(item.key) {
          results.append(item.key)
        }
      }
    }
    return results
  }

  static func checkPickerExist(_ key: String) -> Bool {
    let fileName = key + defaultFormat
    let fileURL = getDestinationURL(for: fileName)
    return FileManager.default.fileExists(atPath: fileURL.path)
  }

  private static func hashFileName(from url: URL) -> String {
    let urlString = url.absoluteString
    let digest = SHA256.hash(
      data: urlString.data(using: .utf8) ?? Data()
    )
    let hashString = digest
      .map { String(format: "%02hhx", $0) }
      .joined()

    let originalName = url
      .deletingPathExtension()
      .lastPathComponent

    let sanitized = originalName
      .replacingOccurrences(of: " ", with: "_")
      .prefix(20)

    return "\(sanitized)_\(hashString.prefix(8))\(defaultFormat)"
  }
}
