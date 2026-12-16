---
name: play-release
description: Get an Android app onto Google Play and keep it there: Play Console setup, release tracks, store listing, Data safety, content rating, target API level and staged rollouts. Use this whenever a build is going to Internal testing, Closed testing or Production, or when Play Console asks for anything.
---

# Play release

The checklist for shipping on Google Play. Uploading is always the Approver's call.

## When to use
- First-time Play Console setup for an app.
- Any upload to a track, or promoting a build between tracks.
- A policy notice, rejection or "action required" message from Google Play.

## One-time setup (per app)
1. Developer account: register as an **organization** when the business has one (needs a D-U-N-S number). New personal accounts must run a closed test with 12 testers for 14 days before production; organization accounts don't.
2. Create the app; choose app or game, free or paid. Free can't become paid later.
3. Turn on **Play App Signing**. Keep the upload key in a password manager and in CI secrets.
4. Store listing: name, short and full description, icon (512 x 512), feature graphic (1024 x 500), phone screenshots.
5. App content: privacy policy URL, ads declaration, content rating (IARC questionnaire), target audience, **Data safety** form (match every SDK: ads, analytics, games services).
6. Countries and pricing.

## Tracks
| Track | Use it for | Who sees it |
|---|---|---|
| Internal testing | Dev builds | Up to 100 testers by email, live within minutes |
| Closed testing | Pre-production | Invited testers or Google Groups |
| Production | Live | Everyone, with a staged rollout |

Promote a build from track to track instead of uploading it again.

## Every release
1. Target API level meets Google Play's current requirement (it rises every year; check the Play Console help page "Target API level requirements").
2. `versionCode` is higher than any upload before; `versionName` matches the release.
3. The release AAB was installed and played on a real phone.
4. Release notes written.
5. Data safety still true (new SDK or data? update it first).
6. Code Reviewer signed off, and the Approver said yes.
7. Production: start the rollout small (for example 10%), watch Android vitals and crashes, then raise it.

## When Google flags something
Stop. Copy the exact message to the Approver with the app, track and version. Don't change policy forms or appeal without their yes.
