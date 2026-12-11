---
title: RAG and memory
section: Learn AI
summary: How agents find the right notes without reading everything, and what embeddings are.
minutes: 3
---

**RAG** stands for retrieval-augmented generation. Before the model answers, a search step finds the few documents most likely to help, and only those go into the context. The model then answers using them.

## Why not just read everything?

Context is limited and costs tokens. A project's notes can be far bigger than what fits. RAG picks the useful handful.

## Embeddings

To search by meaning instead of exact words, text is turned into an **embedding**: a long list of numbers where similar meanings end up close together. "Sign in" and "log in" land near each other even though the words differ. A **vector database** stores these and finds the nearest ones fast.

## Keyword vs meaning

- **Keyword search** finds the words you typed. It's exact and fast. The Console's Library uses it, with typo and synonym help.
- **Meaning search** finds related ideas. Forge's memory service uses embeddings for this.

The best systems use both.

## In Forge

Your project's notes stay plain files you can read. Forge's memory service builds the searchable index on your computer, so agents can pull the right note into a session. Nothing leaves your machine.
