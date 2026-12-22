public import Foundation
internal import NitroModules
public import UIKit

/// Scene delegate events for JavaScript: opened URLs, quick actions and incoming shares. The scene
/// delegate forwards them here; each is held until JavaScript sets its listener, so a cold-start
/// link or quick action is not lost.
public final class T3AppEvents: @unchecked Sendable {
  public static let shared = T3AppEvents()

  private let lock = NSLock()
  private var pendingURLs: [String] = []
  private var urlListener: (any Callback<(String), Void>)?
  private var pendingShortcuts: [String] = []
  private var shortcutListener: (any Callback<(String), Void>)?
  private var hasPendingIncomingShare = false
  private var incomingShareListener: (any Callback<(), Void>)?

  public func open(_ url: URL) {
    if url.host == "incoming-share" {
      notifyIncomingShare()
      return
    }
    let listener: (any Callback<(String), Void>)? = lock.withLock {
      if urlListener == nil { pendingURLs.append(url.absoluteString) }
      return urlListener
    }
    listener?.callAndForget(url.absoluteString)
  }

  public func openShortcut(_ shortcutItem: UIApplicationShortcutItem) {
    let href: String?
    if let userInfoHref = shortcutItem.userInfo?["href"] as? String, !userInfoHref.isEmpty {
      href = userInfoHref
    } else if shortcutItem.type == "new-task" {
      href = "/new"
    } else if shortcutItem.type.hasPrefix("thread:") {
      href = String(shortcutItem.type.dropFirst("thread:".count))
    } else {
      href = nil
    }
    guard let href else { return }
    let listener: (any Callback<(String), Void>)? = lock.withLock {
      if shortcutListener == nil { pendingShortcuts.append(href) }
      return shortcutListener
    }
    listener?.callAndForget(href)
  }

  public func notifyIncomingShare() {
    let listener: (any Callback<(), Void>)? = lock.withLock {
      if incomingShareListener == nil { hasPendingIncomingShare = true }
      return incomingShareListener
    }
    listener?.callAndForget()
  }

  func setOpenURLListener(_ listener: (any Callback<(String), Void>)?) {
    let pending: [String] = lock.withLock {
      urlListener = listener
      guard listener != nil else { return [] }
      defer { pendingURLs = [] }
      return pendingURLs
    }
    for url in pending { listener?.callAndForget(url) }
  }

  func setAppShortcutListener(_ listener: (any Callback<(String), Void>)?) {
    let pending: [String] = lock.withLock {
      shortcutListener = listener
      guard listener != nil else { return [] }
      defer { pendingShortcuts = [] }
      return pendingShortcuts
    }
    for href in pending { listener?.callAndForget(href) }
  }

  func setIncomingShareListener(_ listener: (any Callback<(), Void>)?) {
    let shouldNotify: Bool = lock.withLock {
      incomingShareListener = listener
      guard listener != nil else { return false }
      defer { hasPendingIncomingShare = false }
      return hasPendingIncomingShare
    }
    if shouldNotify { listener?.callAndForget() }
  }
}
