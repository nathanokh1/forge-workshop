---
title: Security ratings on your hosted Console
section: How Forge works
summary: What leaves your computer when you turn this on, where it goes, and how to turn it off and delete it.
minutes: 3
---

Your security ratings live on your computer, in each project's `.forge/security/` folder. That folder is never committed to git. If you also run a copy of the Console on your own website, you can choose to show your ratings there too. **It is off unless you turn it on.**

## What leaves your computer

Only when the setting is on, Forge sends:

- each project's name and its Linear project ID
- each project's ratings (High threat, Consider, Safe) and roadmap ticks
- each project's audit results (pass or fail, when, and a short summary)
- the threat library entries those ratings refer to (public OWASP and CISA lists)

It never sends your code, your keys, your cards or any other file.

## Where it goes

Only to the website address you typed, over HTTPS, with a secret that only your site and your computer know. Your site keeps one copy in private storage (on Vercel, a private Blob store), never in git, and shows it only after you log in. Forge itself and the Forge repo never receive anything.

Forge sends a fresh copy when the Console starts, a few seconds after you change a rating, and when you press **Send now**. The website shows the ratings read-only, with the time they were synced. You still change them on your computer.

## Turning it on

1. Open the **Security** tab in the Console on your computer, press **Site sharing** at the top right, then press **Set up**.
2. Type your site's address and press **Turn on**. Forge shows a secret once.
3. On your host, add that secret as `FORGE_RATINGS_SECRET`, connect a private Blob store, and redeploy.
4. Press **Send now**.

## Turning it off and deleting it

- **Turn off** stops sending. The last copy stays on your site.
- **Delete from my site** asks your site to delete its copy, then turns the setting off.
- To make the secret useless, remove `FORGE_RATINGS_SECRET` from your host. Turning the setting on again makes a new secret.

The setting and its secret are kept in your computer's app settings folder (on Windows `%APPDATA%\Forge`), not in any project or in the Forge folder.

## Is it working?

The **Site sharing** button shows a green light when your site took the last send. Press it to see when that was, or the reason a send failed.
