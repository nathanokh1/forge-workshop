// ForgeMenu.swift: Forge in the Mac menu bar.
//
// forge-mac-app.sh compiles this into "Forge Console.app" (swiftc comes with the Xcode
// Command Line Tools, which git already needs). The app has no Dock icon and no window,
// just a menu bar item:
//   Open Forge Console
//   Pause background checks / Resume   (update checks and the automatic library sync)
//   Start / Stop / Restart the Console
//   Settings > Start Forge when you log in
//              Open the Console when Forge starts
//   Quit Forge                          (stops the Console and removes the menu bar item)
//
// The Console itself runs as a background node process with no Terminal window.
// Settings live in ~/Library/Application Support/Forge/tray.json; logging in starts it
// through ~/Library/LaunchAgents/com.forge.menu.plist.

import AppKit
import Foundation

let port = ProcessInfo.processInfo.environment["FORGE_CONSOLE_PORT"] ?? "8771"
let base = "http://127.0.0.1:\(port)"
let home = FileManager.default.homeDirectoryForCurrentUser.path
let forgeDir = ProcessInfo.processInfo.environment["FORGE_DIR"] ?? "\(home)/.forge"
let consoleScript = "\(forgeDir)/forge-global/scripts/forge-console.sh"
let supportDir = "\(home)/Library/Application Support/Forge"
let settingsFile = "\(supportDir)/tray.json"
let agentFile = "\(home)/Library/LaunchAgents/com.forge.menu.plist"
let agentLabel = "com.forge.menu"

struct Status { let paused: Bool; let version: String }

// MARK: - Talking to the Console

func request(_ path: String, method: String = "GET", body: String? = nil, timeout: TimeInterval = 2) -> [String: Any]? {
    guard let url = URL(string: base + path) else { return nil }
    var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
    req.httpMethod = method
    if method == "POST" {
        req.setValue("1", forHTTPHeaderField: "X-Forge-Console")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = (body ?? "{}").data(using: .utf8)
    }
    let done = DispatchSemaphore(value: 0)
    var result: [String: Any]? = nil
    URLSession.shared.dataTask(with: req) { data, response, _ in
        if let http = response as? HTTPURLResponse, http.statusCode == 200, let data = data,
           let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            result = json
        }
        done.signal()
    }.resume()
    _ = done.wait(timeout: .now() + timeout + 1)
    return result
}

func consoleStatus() -> Status? {
    guard let s = request("/api/console/status"), (s["ok"] as? Bool) == true else { return nil }
    return Status(paused: (s["paused"] as? Bool) ?? false, version: (s["version"] as? String) ?? "")
}

/// Start the Console in the background with forge-console.sh (it finds Node the usual places).
func startConsole() -> Bool {
    if consoleStatus() != nil { return true }
    guard FileManager.default.fileExists(atPath: consoleScript) else { return false }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/bash")
    p.arguments = ["-c", "export PATH=\"/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH\"; " +
                   "[ -s \"$HOME/.nvm/nvm.sh\" ] && . \"$HOME/.nvm/nvm.sh\" >/dev/null 2>&1; " +
                   "exec /bin/bash \"\(consoleScript)\" --background --no-browser"]
    var env = ProcessInfo.processInfo.environment
    env["FORGE_DIR"] = forgeDir
    p.environment = env
    p.standardOutput = FileHandle.nullDevice
    p.standardError = FileHandle.nullDevice
    do { try p.run() } catch { return false }
    p.waitUntilExit()
    for _ in 0..<20 {
        if consoleStatus() != nil { return true }
        Thread.sleep(forTimeInterval: 0.25)
    }
    return false
}

func stopConsole() {
    guard consoleStatus() != nil else { return }
    _ = request("/api/console/stop", method: "POST")
    for _ in 0..<20 {
        if consoleStatus() == nil { return }
        Thread.sleep(forTimeInterval: 0.25)
    }
}

func openInBrowser() {
    if let url = URL(string: base + "/") { NSWorkspace.shared.open(url) }
}

// MARK: - Settings

func readOpenAtStart() -> Bool {
    guard let data = FileManager.default.contents(atPath: settingsFile),
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return false }
    return (json["openAtStart"] as? Bool) ?? false
}

func saveOpenAtStart(_ on: Bool) {
    try? FileManager.default.createDirectory(atPath: supportDir, withIntermediateDirectories: true)
    if let data = try? JSONSerialization.data(withJSONObject: ["openAtStart": on], options: [.prettyPrinted]) {
        FileManager.default.createFile(atPath: settingsFile, contents: data)
    }
}

func autostartOn() -> Bool { FileManager.default.fileExists(atPath: agentFile) }

func setAutostart(_ on: Bool) {
    if on {
        let appPath = Bundle.main.bundlePath
        let plist: [String: Any] = [
            "Label": agentLabel,
            "ProgramArguments": ["/usr/bin/open", "-g", "-a", appPath, "--args", "--at-logon"],
            "RunAtLoad": true,
        ]
        try? FileManager.default.createDirectory(atPath: (agentFile as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
        if let data = try? PropertyListSerialization.data(fromPropertyList: plist, format: .xml, options: 0) {
            FileManager.default.createFile(atPath: agentFile, contents: data)
        }
    } else {
        try? FileManager.default.removeItem(atPath: agentFile)
    }
}

// MARK: - Menu bar

final class ForgeMenu: NSObject, NSApplicationDelegate, NSMenuDelegate {
    var item: NSStatusItem!
    let menu = NSMenu()
    let stateItem = NSMenuItem(title: "Forge is starting...", action: nil, keyEquivalent: "")
    var pauseItem: NSMenuItem!
    var startItem: NSMenuItem!
    var stopItem: NSMenuItem!
    var restartItem: NSMenuItem!
    var autoItem: NSMenuItem!
    var openAtItem: NSMenuItem!
    var status: Status? = nil
    var timer: Timer?

    func add(_ title: String, _ action: Selector, to m: NSMenu) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: "")
        i.target = self
        m.addItem(i)
        return i
    }

    func applicationDidFinishLaunching(_ note: Notification) {
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = item.button {
            if let img = NSImage(systemSymbolName: "hammer.fill", accessibilityDescription: "Forge") {
                img.isTemplate = true
                button.image = img
            } else {
                button.title = "Forge"
            }
            button.toolTip = "Forge"
        }

        menu.delegate = self
        menu.autoenablesItems = false
        _ = add("Open Forge Console", #selector(openConsole), to: menu)
        stateItem.isEnabled = false
        menu.addItem(stateItem)
        menu.addItem(.separator())
        pauseItem = add("Pause background checks", #selector(togglePause), to: menu)
        startItem = add("Start the Console", #selector(start), to: menu)
        stopItem = add("Stop the Console", #selector(stop), to: menu)
        restartItem = add("Restart the Console", #selector(restart), to: menu)
        menu.addItem(.separator())
        let settings = NSMenuItem(title: "Settings", action: nil, keyEquivalent: "")
        let sub = NSMenu()
        sub.autoenablesItems = false
        autoItem = add("Start Forge when you log in", #selector(toggleAutostart), to: sub)
        openAtItem = add("Open the Console when Forge starts", #selector(toggleOpenAt), to: sub)
        settings.submenu = sub
        menu.addItem(settings)
        menu.addItem(.separator())
        _ = add("Quit Forge", #selector(quit), to: menu)
        item.menu = menu

        let atLogon = CommandLine.arguments.contains("--at-logon")
        DispatchQueue.global().async {
            let up = startConsole()
            DispatchQueue.main.async {
                self.refresh()
                if !up { self.alert("The Console didn't start. Open Terminal and run forge-console to see why.") }
                else if !atLogon || readOpenAtStart() { openInBrowser() }
            }
        }
        timer = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { _ in self.refreshInBackground() }
    }

    // Opening the app again (Launchpad, Spotlight, Dock) opens the Console.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        openConsole()
        return false
    }

    func menuWillOpen(_ menu: NSMenu) { refresh() }

    func refreshInBackground() {
        DispatchQueue.global().async {
            let s = consoleStatus()
            DispatchQueue.main.async { self.paint(s) }
        }
    }

    func refresh() { paint(consoleStatus()) }

    func paint(_ s: Status?) {
        status = s
        if let s = s {
            stateItem.title = (s.paused ? "Paused" : "Running") + (s.version.isEmpty ? "" : " - Forge \(s.version)")
            item.button?.toolTip = s.paused ? "Forge: paused" : "Forge: running"
            item.button?.appearsDisabled = s.paused
        } else {
            stateItem.title = "Console stopped"
            item.button?.toolTip = "Forge: Console stopped"
            item.button?.appearsDisabled = true
        }
        pauseItem.title = (s?.paused ?? false) ? "Resume background checks" : "Pause background checks"
        pauseItem.isEnabled = s != nil
        startItem.isEnabled = s == nil
        stopItem.isEnabled = s != nil
        restartItem.isEnabled = s != nil
        autoItem.state = autostartOn() ? .on : .off
        openAtItem.state = readOpenAtStart() ? .on : .off
    }

    func alert(_ text: String) {
        let a = NSAlert()
        a.messageText = "Forge"
        a.informativeText = text
        NSApp.activate(ignoringOtherApps: true)
        a.runModal()
    }

    func inBackground(_ work: @escaping () -> Void) {
        DispatchQueue.global().async {
            work()
            DispatchQueue.main.async { self.refresh() }
        }
    }

    @objc func openConsole() {
        inBackground { if startConsole() { DispatchQueue.main.async { openInBrowser() } } }
    }
    @objc func start() { inBackground { _ = startConsole() } }
    @objc func stop() { inBackground { stopConsole() } }
    @objc func restart() { inBackground { stopConsole(); _ = startConsole() } }
    @objc func togglePause() {
        let body = (status?.paused ?? false) ? "{\"paused\":false}" : "{\"paused\":true}"
        inBackground {
            if request("/api/console/pause", method: "POST", body: body) == nil {
                DispatchQueue.main.async { self.alert("This Console is too old to pause. Update Forge first.") }
            }
        }
    }
    @objc func toggleAutostart() { setAutostart(!autostartOn()); refresh() }
    @objc func toggleOpenAt() { saveOpenAtStart(!readOpenAtStart()); refresh() }
    @objc func quit() {
        DispatchQueue.global().async {
            stopConsole()
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
    }
}

let app = NSApplication.shared
let delegate = ForgeMenu()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
