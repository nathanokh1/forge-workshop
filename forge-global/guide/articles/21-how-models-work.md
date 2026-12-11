---
title: How AI models work: tokens and context
section: Learn AI
summary: What a model actually does, what tokens and the context window are, and why it forgets.
minutes: 4
---

A large language model (LLM) is a program trained on huge amounts of text to predict what comes next. Ask it a question and it writes the answer one small piece at a time, each piece chosen from everything before it.

## Tokens

Those small pieces are **tokens**, usually a word or part of a word. "Forge installs quickly" is about four tokens. Models are priced and limited by tokens, both what you send and what they write.

## The context window

The **context window** is how much text the model can see at once: your message, the files it read, the conversation so far, and its own instructions. Modern models can hold a lot, often hundreds of pages, but not unlimited. When a conversation gets too long, older parts get summarized or dropped.

## Why it forgets

The model itself keeps nothing between sessions. Every session starts blank, with only what's put into its context. That's why Forge has memory: it puts the right notes back into context at the start of each session.

## Why it can be wrong

The model predicts likely text, not checked facts. It can sound sure and still be wrong, which is called a **hallucination**. Good harnesses make agents check their work: run the tests, read the file, look it up. Forge's verify-change skill exists for this.

## Temperature

Some tools let you set **temperature**: low makes answers more predictable, high makes them more varied. For code, lower is usually better.
