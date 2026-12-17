# Releasing Forge

A release is a VERSION bump merged to main. Nobody tags by hand.

## Checklist

1. Tests pass: `node --test forge-global/test/*.test.mjs forge-global/orchestrator/test/*.mjs`.
2. Run gitleaks on the branch. Nothing from `.forge/security/` (ratings, audits, findings) may be in any commit; this repo is public.
3. Bump `VERSION` and add the entry at the **top** of `CHANGELOG.md`.
4. Merge to main. `.github/workflows/release.yml` runs the tests again and tags `v<VERSION>`.
5. Computers with Forge pick it up from the **Update** button in the Console (or `forge-update`).
6. Website copies of the Console: a site that copies the Console with `forge-global/console/export-hosted.mjs` should run that copy from a scheduled GitHub Action that watches this repo's tags, so each release reaches it with no copying by hand (see `docs/console-hosting.md`). Run that Action by hand to publish at once.
7. Check that both copies show the same version: the footer reads **Forge Console v<VERSION>** on the local Console and on the website copy.
