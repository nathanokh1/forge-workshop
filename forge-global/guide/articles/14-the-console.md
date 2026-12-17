---
title: The Console
section: How Forge works
summary: A tour of the rooms in each project, and the buttons along the top.
minutes: 2
---

The Console runs on your computer at `http://127.0.0.1:8771`. Your Forge version shows at the top.

## Opening it

- **Mac:** **Forge Console** in Launchpad, or Cmd+Space and type *Forge*.
- **Windows:** the **Forge Console** icon on your desktop or in the Start menu.
- **Any browser:** **http://127.0.0.1:8771**. Bookmark it.
- **Terminal:** `forge-console`

## Rooms in each project

- **Overview:** where the project stands: milestones, what's in progress, and what needs you.
- **Board:** cards by status. Drag a card to move it. It's your local board, or Linear if you turned it on.
- **Flows:** diagrams of how the app works, drawn by your agent as it builds.
- **Library:** two views. **Articles** to read, and the **Glossary**: every term A to Z, the Guide's AI words plus each project's own. Search covers both, across all your projects.
- **Features:** shows up when a project has it. What the app does and whether each part works yet.
- **Changes:** changes you've asked for that are waiting for the agent.
- **Artifacts:** mockups, docs, whiteboards and reports saved in the project's `.forge/artifacts/` folder. A website copy of the Console reads the project's GitHub main branch, so it only shows what has been sent there. The bar above the drop zone says whether it has; press **Send to GitHub** when it hasn't. See **How artifacts and security ratings get to your website**.

## Along the top

- **Project settings:** this project's folder, GitHub repo, Linear board, artifacts and security sharing, each with a light (green, orange, red) and a button to fix or connect it. **Check again** asks GitHub and Linear right now.
- **+ Add project:** from this computer or from GitHub.
- **Connections:** GitHub, Linear, agent tools and keys.
- **How it works:** a quick explanation, your version, and a check for updates.
- **?:** the walkthrough again.

## Is it private?

Yes. It only listens on your own computer, and its buttons that change things only work from the Console page itself.
