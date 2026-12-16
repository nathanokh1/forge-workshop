#!/usr/bin/env python3
"""forge-tray.py: Forge in the Linux tray (GNOME with the AppIndicator extension, KDE,
XFCE, Cinnamon, MATE and most others).

Keeps the Forge Console running in the background and gives it a tray menu:
  Open Forge Console
  Pause background checks / Resume   (update checks and the automatic library sync)
  Start / Stop / Restart the Console
  Settings > Start Forge when you log in
             Open the Console when Forge starts
  Quit Forge                          (stops the Console and removes the tray icon)

Needs python3-gi with AyatanaAppIndicator3 (or AppIndicator3). Without it, exits with
code 3 so forge-tray.sh can fall back to starting the Console alone.

  forge-tray.py [--open] [--at-logon]
"""
import fcntl
import json
import os
import subprocess
import sys
import threading
import urllib.request
import webbrowser

PORT = os.environ.get("FORGE_CONSOLE_PORT", "8771")
BASE = "http://127.0.0.1:" + PORT
HERE = os.path.dirname(os.path.abspath(__file__))
FORGE_GLOBAL = os.path.dirname(os.path.dirname(HERE))
CONSOLE_SH = os.path.join(FORGE_GLOBAL, "scripts", "forge-console.sh")
ICON = os.path.join(FORGE_GLOBAL, "console", "icons", "icon-192.png")
CONFIG_HOME = os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config")
SETTINGS = os.path.join(CONFIG_HOME, "forge", "tray.json")
AUTOSTART = os.path.join(CONFIG_HOME, "autostart", "forge.desktop")
LOCK = os.path.join(os.environ.get("XDG_RUNTIME_DIR") or "/tmp", "forge-tray-%d.lock" % os.getuid())

OPEN = "--open" in sys.argv
AT_LOGON = "--at-logon" in sys.argv


def open_browser():
    try:
        subprocess.Popen(["xdg-open", BASE + "/"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        webbrowser.open(BASE + "/")


# One tray at a time; starting it again with --open just opens the Console.
_lock = open(LOCK, "w")
try:
    fcntl.flock(_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except OSError:
    if OPEN:
        open_browser()
    sys.exit(0)

try:
    import gi
    gi.require_version("Gtk", "3.0")
    try:
        gi.require_version("AyatanaAppIndicator3", "0.1")
        from gi.repository import AyatanaAppIndicator3 as AppIndicator
    except (ValueError, ImportError):
        gi.require_version("AppIndicator3", "0.1")
        from gi.repository import AppIndicator3 as AppIndicator
    from gi.repository import GLib, Gtk
except (ImportError, ValueError):
    sys.stderr.write("No tray support: install python3-gi and gir1.2-ayatanaappindicator3-0.1\n")
    sys.exit(3)


# --- The Console ---------------------------------------------------------------
def request(path, body=None, timeout=2):
    req = urllib.request.Request(BASE + path, method="POST" if body is not None else "GET")
    if body is not None:
        req.add_header("X-Forge-Console", "1")
        req.add_header("Content-Type", "application/json")
        req.data = json.dumps(body).encode()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode() or "{}")
    except Exception:
        return None


def status():
    s = request("/api/console/status")
    return s if s and s.get("ok") else None


def start_console():
    if status():
        return True
    if not os.path.exists(CONSOLE_SH):
        return False
    subprocess.run(["bash", CONSOLE_SH, "--background", "--no-browser"],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60)
    return status() is not None


def stop_console():
    if not status():
        return
    request("/api/console/stop", {})
    for _ in range(20):
        if not status():
            return
        threading.Event().wait(0.25)


# --- Settings ------------------------------------------------------------------
def open_at_start():
    try:
        with open(SETTINGS) as f:
            return bool(json.load(f).get("openAtStart"))
    except Exception:
        return False


def set_open_at_start(on):
    os.makedirs(os.path.dirname(SETTINGS), exist_ok=True)
    with open(SETTINGS, "w") as f:
        json.dump({"openAtStart": bool(on)}, f)


def set_autostart(on):
    if on:
        os.makedirs(os.path.dirname(AUTOSTART), exist_ok=True)
        with open(AUTOSTART, "w") as f:
            f.write("[Desktop Entry]\nType=Application\nName=Forge\nComment=Forge tray icon and Console\n"
                    "Exec=bash \"%s\" --at-logon\nIcon=%s\nX-GNOME-Autostart-enabled=true\nNoDisplay=true\n"
                    % (os.path.join(HERE, "forge-tray.sh"), ICON))
    elif os.path.exists(AUTOSTART):
        os.remove(AUTOSTART)


# --- Tray ----------------------------------------------------------------------
class Tray:
    def __init__(self):
        self.status = None
        self.busy = False
        self.ind = AppIndicator.Indicator.new("forge", ICON if os.path.exists(ICON) else "applications-development",
                                              AppIndicator.IndicatorCategory.APPLICATION_STATUS)
        self.ind.set_status(AppIndicator.IndicatorStatus.ACTIVE)
        self.ind.set_title("Forge")
        m = Gtk.Menu()
        self.open_item = self.add(m, "Open Forge Console", lambda *_: self.work(lambda: start_console() and GLib.idle_add(open_browser)))
        self.state_item = self.add(m, "Forge is starting...", None)
        self.state_item.set_sensitive(False)
        m.append(Gtk.SeparatorMenuItem())
        self.pause_item = self.add(m, "Pause background checks", lambda *_: self.toggle_pause())
        self.start_item = self.add(m, "Start the Console", lambda *_: self.work(start_console))
        self.stop_item = self.add(m, "Stop the Console", lambda *_: self.work(stop_console))
        self.restart_item = self.add(m, "Restart the Console", lambda *_: self.work(lambda: (stop_console(), start_console())))
        m.append(Gtk.SeparatorMenuItem())
        settings = Gtk.MenuItem(label="Settings")
        sub = Gtk.Menu()
        self.auto_item = Gtk.CheckMenuItem(label="Start Forge when you log in")
        self.auto_item.set_active(os.path.exists(AUTOSTART))
        self.auto_item.connect("toggled", lambda i: set_autostart(i.get_active()))
        self.open_at_item = Gtk.CheckMenuItem(label="Open the Console when Forge starts")
        self.open_at_item.set_active(open_at_start())
        self.open_at_item.connect("toggled", lambda i: set_open_at_start(i.get_active()))
        sub.append(self.auto_item)
        sub.append(self.open_at_item)
        settings.set_submenu(sub)
        m.append(settings)
        m.append(Gtk.SeparatorMenuItem())
        self.add(m, "Quit Forge", lambda *_: self.work(stop_console, then=Gtk.main_quit))
        m.show_all()
        self.ind.set_menu(m)
        GLib.timeout_add_seconds(15, self.poll)

    def add(self, menu, label, fn):
        i = Gtk.MenuItem(label=label)
        if fn:
            i.connect("activate", fn)
        menu.append(i)
        return i

    def work(self, fn, then=None):
        """Run fn off the GTK thread, then repaint (and optionally run then)."""
        def run():
            try:
                fn()
            finally:
                GLib.idle_add(self.paint, status())
                if then:
                    GLib.idle_add(then)
        threading.Thread(target=run, daemon=True).start()

    def toggle_pause(self):
        paused = bool(self.status and self.status.get("paused"))
        self.work(lambda: request("/api/console/pause", {"paused": not paused}))

    def poll(self):
        threading.Thread(target=lambda: GLib.idle_add(self.paint, status()), daemon=True).start()
        return True

    def paint(self, s):
        self.status = s
        if s:
            self.state_item.set_label(("Paused" if s.get("paused") else "Running") + " - Forge " + str(s.get("version", "")))
        else:
            self.state_item.set_label("Console stopped")
        self.pause_item.set_label("Resume background checks" if s and s.get("paused") else "Pause background checks")
        self.pause_item.set_sensitive(bool(s))
        self.start_item.set_sensitive(not s)
        self.stop_item.set_sensitive(bool(s))
        self.restart_item.set_sensitive(bool(s))
        return False


def main():
    ok = Gtk.init_check(sys.argv)
    if not (ok[0] if isinstance(ok, tuple) else ok):
        sys.stderr.write("No desktop to show a tray icon on.\n")
        sys.exit(3)
    try:
        tray = Tray()
    except Exception as e:
        sys.stderr.write("No tray support: %s\n" % e)
        sys.exit(3)

    def first():
        up = start_console()
        GLib.idle_add(tray.paint, status())
        if up and (OPEN or (AT_LOGON and open_at_start())):
            GLib.idle_add(open_browser)
    threading.Thread(target=first, daemon=True).start()
    Gtk.main()


if __name__ == "__main__":
    main()
