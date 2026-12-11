---
title: MCP explained
section: Learn AI
summary: The Model Context Protocol: how agents plug into tools like GitHub, a browser or memory.
minutes: 3
---

**MCP**, the Model Context Protocol, is an open standard for connecting AI agents to tools and data. Think of it as a universal plug: a tool that speaks MCP works with any agent that speaks MCP.

## Servers and clients

- An **MCP server** offers tools. The GitHub server offers "open a pull request". The browser server offers "load this page and take a screenshot".
- An **MCP client** is the agent's app, like Cursor or Claude Code. It connects to servers and lets the model call their tools.

## In Forge

Forge keeps one list of MCP servers and gives it to every project. By default you get:

- **Memory:** Forge's long-term memory.
- **GitHub tools:** branches, pull requests, issues.
- **Browser:** so agents can check the pages they build.

Others are opt-in in **Connections**: web search, your whole projects folder, computer control, SSH and Linear. The powerful ones ask before turning on.

## Is it safe?

An MCP tool can do whatever it's built to do, with your permissions. So only turn on what you need, prefer well-known servers, and keep the powerful ones off unless a task calls for them. Forge's defaults follow that rule.
