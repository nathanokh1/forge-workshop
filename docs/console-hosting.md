# Host your own Forge Console

Forge never hosts your Console. Each user runs their own copy. There are three levels. Level 1 is the default.

## Level 1 — Local (default)

```bash
forge-console
```

Opens `http://127.0.0.1:8771` on this computer (also binds `::1` so `http://localhost:8771` works). No account, nothing leaves the machine. Works on Mac, Linux, and Windows. The board reads Linear when linked; otherwise it shows `memory/backlog.md` as a read-only local board.

**Windows extras**

```powershell
forge-console -Background          # start detached, open the browser
forge-console -InstallShortcut     # Desktop + Start Menu icon
forge-console -InstallAutostart    # Startup-folder shortcut (off by default)
forge-console -RemoveAutostart
```

Prefer `http://127.0.0.1:8771` if a browser still fails on `localhost`. If the port is busy and the Console is already up, the launcher exits 0 and reuses it.

`forge-open` uses the Console URL in `~/.forge/config.json` (`forgeConsole.url`). If that is empty, it opens the local URL above.

## Level 2 — Publish on a host you own

The Console is static files (`index.html`, `console.css`, `console.js`) plus a generated `snapshot.json`. You can put those on any static host you control (Vercel, Netlify, GitHub Pages, your own domain) **behind a login**.

1. Run `node forge-global/bin/forge-console-snapshot.mjs` so `forge-global/console/snapshot.json` is current.
2. Upload the `forge-global/console/` static files and that snapshot to your host.
3. Put the site behind your host's auth (or your own login). Do not leave a public URL that shows your project board.
4. Set `forgeConsole.url` in `~/.forge/config.json` to that HTTPS URL so `forge-open` uses it.

The local Board reads Linear live when `LINEAR_API_KEY` is set (Connections, Keys). Card moves and "Suggest change" need a live server with `LINEAR_API_KEY` (and for non-local binds, `FORGE_CONSOLE_TOKEN`). A pure static publish is view-only. Forge does not provide hosting, accounts, or passwords for other people.

## Level 3 — Phone access without hosting

Keep level 1 running on your computer and reach it over **your own** Tailscale (or similar mesh VPN):

1. Install Tailscale on the computer that runs `forge-console` and on your phone.
2. Bind only after you understand the risk. By default the server listens on `127.0.0.1` and `::1`. To listen on a Tailscale IP you must set `FORGE_CONSOLE_HOST` **and** `FORGE_CONSOLE_TOKEN` (the server refuses a non-local bind without a token).
3. Open `http://<tailscale-ip>:8771` on your phone and sign in with that token.

Never expose the Console on a public IP without a token. Treat the token like a password.

## Browser install

The local Console ships a web app manifest and icons. In Chrome or Edge, use Install app / Open as window while on `http://127.0.0.1:8771`.
