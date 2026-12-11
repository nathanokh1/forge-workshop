---
title: Agent architecture patterns
section: Learn AI
summary: Common ways to structure AI agents, from a single loop to teams, and when each fits.
minutes: 4
---

"Agent architecture" is how you arrange models, tools and steps to get work done. A few patterns cover most real systems.

## 1. Single agent with tools

One model in a loop with a set of tools. Simple and surprisingly capable. Most coding agents start here.

## 2. Plan, then execute

First write a plan, then carry it out step by step. Plans catch wrong turns early and give you something to approve. Forge's Architect then Builder is this pattern.

## 3. Specialist roles

Several agents, each with one job and its own instructions: research, build, review. They hand off through documents. Clear jobs make each step better. This is Forge's six roles.

## 4. Orchestrator and workers

One coordinating agent splits a big job and hands pieces to worker agents running in parallel, then combines the results. Good for wide tasks, like changing many files. It costs more tokens.

## 5. Reviewer or critic

A second agent (or the same one, freshly prompted) checks the first one's work. Catching mistakes is cheaper than shipping them. Forge's Code reviewer only reads; it never edits.

## 6. Human in the loop

The system stops and asks a person at key points: before anything risky, or when unsure. Forge's Charter builds this in: the Approver can always say stop.

## Choosing

Start with the simplest pattern that works. Add roles, review or parallel workers only when you can see the simple version failing.
