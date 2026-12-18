---
title: How artifacts and security ratings get to your website
section: How Forge works
summary: Two pictures. Where your artifacts and your security ratings live, how each one reaches a website copy of the Console, and what to press when it doesn't match.
minutes: 4
---

The Console on your computer reads files on your computer. A website copy of the Console can't see your computer, so each kind of thing has its own road to get there. Artifacts and security ratings take **different roads on purpose**: artifacts are meant to be shared with every agent, and ratings are meant to stay private.

## Artifacts: through GitHub

```
 YOUR COMPUTER                          GITHUB                       YOUR WEBSITE
 ─────────────                          ──────                       ────────────
 You drop a file, or an agent
 saves one
        │
        ▼
 <project>/.forge/artifacts/
   manifest.json  (the list)
   each file + its preview
        │
        │  Send to GitHub
        │  (or by itself, once
        │   the library is there)
        ▼
                                 project repo, main branch
                                 .forge/artifacts/ ──────────────▶ Artifacts tab
                                                     reads main     (read-only)
```

- **Where they live:** in each project's `.forge/artifacts/` folder, next to the code, so every agent working on the project can read them.
- **How they get to the website:** the website reads the project's GitHub repo, **main branch only**. Until the library is on main, the website shows fewer artifacts, or none.
- **What Send to GitHub does:** it takes main as it is on GitHub, swaps in your `.forge/artifacts/` folder, and pushes one commit straight to main. It doesn't use or change the branch you're working on, and it doesn't take any of your other unsaved work. If your project folder is behind GitHub, that's fine.
- **After the first send, it keeps itself in step.** New work on this computer goes up by itself. A send never removes what's only on GitHub.
- **Work saved straight to GitHub comes down by itself.** When your AI (in the cloud, or in a claude.ai chat with GitHub) pushes artifacts or flows, the Console looks at GitHub every couple of minutes and catches this folder up, the same as `git pull`. It only does that when it's safe: the folder is on main, has no commits of its own waiting, and none of your unsaved changes touch a file that changed on GitHub. Your unsaved work is never touched. If it can't, the bar says why and which files are in the way.
- **Flows and agent instructions go too.** `docs/console/console.json` (Flows) and `AGENTS.md` go up with the library, so the website shows the same flows and cloud agents read the same rules. If GitHub already has a newer copy of one of them, Forge leaves it alone.
- **Connect your AI** (Artifacts, Flows, or Project settings) teaches the project's agents to save their mockups, docs and flows here by themselves, and gives you prompts to bring in work from claude.ai or ChatGPT.
- **Private items** (Mark private) never leave your computer. The website shows a placeholder for them.
- **Big files** (PDF, Office files, files over a few MB) go through Git LFS. GitHub keeps only a pointer, so the website shows a placeholder and they open on your computer.

**The bar above the drop zone tells you where you stand:**

| Light | It means | Do this |
|---|---|---|
| Green | The website shows the same library. | Nothing. |
| Orange | Some files aren't on GitHub's main yet, or GitHub has newer work than this folder. | Usually nothing: it fixes itself. Otherwise press the button it shows. |
| Red | It can't be sent (not a git repo, no GitHub remote, or a .gitignore line). | Read the message. It says what to change. |

If Send fails, the message says why. The common ones: your computer isn't signed in to GitHub (open the project in GitHub Desktop or run `git push` once to sign in), or main is protected and only takes pull requests.

## Security ratings: straight to your site, never GitHub

```
 THE INTERNET               YOUR COMPUTER                            YOUR WEBSITE
 ────────────               ─────────────                            ────────────
 OWASP Top 10,
 OWASP LLM Top 10,  ──▶  threat library
 CISA exploited list      (shared by all projects,
                           in your app settings folder)
                                 │
                                 │ you rate each threat
                                 ▼
                          <project>/.forge/security/
                            ratings.json, audits.json
                            (never in git)
                                 │
                                 │  Site sharing: On
                                 │  HTTPS + your secret
                                 └──────────────────────────────▶ private storage
                                                                  (never in git)
                                                                       │
                                                                       ▼
                                                                  Security tab,
                                                                  after you log in
```

- **Where they live:** each project's `.forge/security/` folder. Forge keeps that folder in `.gitignore` and refuses to work if git ever tracks it. Send to GitHub never touches it.
- **How they get to the website:** only if you turn on **Site sharing** (Security tab, top right). Forge sends them over HTTPS to your own site, which keeps them in private storage and shows them only after you log in. GitHub never sees them.
- **When they're sent:** when the Console starts, a few seconds after you change a rating, and when you press **Send now**.
- **The light on Site sharing:** green means your site took the last send. Red means it didn't, and pressing it shows why.

See **Security ratings on your hosted Console** for setup and how to delete the copy on your site.

## Quick answers

- **The website shows fewer artifacts than my computer.** Open that project's Artifacts tab on your computer. If the bar is orange, press Send to GitHub, wait a minute or two, then refresh the website.
- **The website shows no ratings.** Check the Site sharing light in the Security tab on your computer.
- **Can I change things on the website?** Not artifacts or ratings. Those are changed on your computer and flow out from there. Board cards are the exception: they come from Linear, so both copies change the same cards.
