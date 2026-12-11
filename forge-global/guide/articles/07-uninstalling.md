---
title: Uninstalling Forge
section: Getting set up
summary: What forge-uninstall removes, what it keeps, and how to put Forge back.
minutes: 2
---

Run `forge-uninstall`. It asks once, then:

**Removes:** Forge's commands from your shell, the memory background service, the Console shortcuts, and the Claude Code skill.

**Moves aside, doesn't delete:** your `.forge` folder becomes `.forge-uninstalled-` plus the date. Your settings and your own Charter are in there.

**Keeps:** your projects, your saved memories and your API keys.

## Put it back

Run the install command again. Projects that had Forge before show up in **+ Add project** with a **Reconnect** button.

## No forge-uninstall command?

Older installs didn't have it:

- Mac or Linux: `curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/forge-uninstall.sh | bash`
- Windows: `irm https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/windows/forge-uninstall.ps1 | iex`
