---
title: Running AI locally
section: Learn AI
summary: What it means to run a model on your own computer, when it's worth it, and what you need.
minutes: 3
---

Most people use AI models in the cloud: your request goes to the provider's servers and the answer comes back. You can also run smaller **open-weight** models on your own computer.

## Why run locally

- **Privacy:** nothing leaves your machine.
- **Cost:** no per-token bill once you have the hardware.
- **Offline:** works without the internet.

## The trade-offs

- **Smaller models:** what fits on a home computer is usually less capable than the best cloud models, especially for big coding tasks.
- **Hardware:** a graphics card (GPU) with plenty of memory (VRAM) helps a lot. As a rough guide, a model needs about half a gigabyte of VRAM per billion parameters at common compression levels.
- **Setup:** you run and update it yourself.

## How people do it

Tools like Ollama download and serve models with one command. Many coding tools can then point at your local model instead of a cloud one.

## A good split

Use local models for private or simple jobs (summaries, search, quick questions) and cloud models for hard coding work. Forge works with either, because it's the harness, not the model.
