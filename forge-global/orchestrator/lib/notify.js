import fs from "fs";
import path from "path";
import { spawn } from "child_process";

/**
 * Phase 3 — tell the Approver when the team is stuck.
 *
 * Charter II: do not stand idly by. A blocked orchestrator that says nothing
 * is a silent failure. Writes a durable file first, then best-effort toast.
 */

export function notifyBlocked(projectRoot, reason) {
  const opsDir = path.join(projectRoot, "memory", "ops");
  const file = path.join(opsDir, "BLOCKED.md");

  try {
    fs.writeFileSync(
      file,
      [
        "# Blocked — needs the Approver",
        "",
        `**When:** ${new Date().toISOString()}`,
        "",
        `**Why:** ${reason}`,
        "",
        "The orchestrator stopped rather than working around this.",
        "Resolve it, then delete this file (or it will be overwritten next block).",
        "",
      ].join("\n")
    );
  } catch {
    /* ops dir may not exist yet */
  }

  if (process.platform !== "win32") return;

  // Best-effort desktop toast. Never let notification failure break a poll.
  const message = String(reason).replace(/["'`$]/g, "").slice(0, 180);
  const ps = [
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] > $null",
    "$t = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
    "$n = $t.GetElementsByTagName('text')",
    "$n.Item(0).AppendChild($t.CreateTextNode('Forge is blocked')) > $null",
    `$n.Item(1).AppendChild($t.CreateTextNode('${message}')) > $null`,
    "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Forge').Show([Windows.UI.Notifications.ToastNotification]::new($t))",
  ].join("; ");

  try {
    const child = spawn(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-Command", ps],
      { detached: true, stdio: "ignore", windowsHide: true }
    );
    child.unref();
  } catch {
    /* toast is a nicety, not a requirement */
  }
}

export function clearBlocked(projectRoot) {
  const file = path.join(projectRoot, "memory", "ops", "BLOCKED.md");
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    /* ignore */
  }
}
