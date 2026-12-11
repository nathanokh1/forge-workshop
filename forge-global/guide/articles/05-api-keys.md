---
title: API keys, and rotating them
section: Getting set up
summary: Which keys exist, when you need one, how to add one safely, and why you should replace them now and then.
minutes: 3
---

An API key is a long secret code that lets a program use a paid service as you. Most people need **no keys** to use Forge.

## When you need one

| Key | Only needed for |
|---|---|
| Anthropic | Forge starting Claude agents on its own, or the Computer control tool |
| Cursor | Forge starting Cursor agents on its own |
| Brave | The extra Web search tool |

GitHub isn't a key. That's the **Sign in** button.

## Add a key

1. In the Console open **Connections** and scroll to **Keys**.
2. Press **Get a key**. It opens the provider's page. Make a key there and copy it.
3. Press **Add key**. A small Terminal or PowerShell window opens.
4. Paste the key and press Enter. Nothing shows while you paste. That's on purpose.

The Console only ever shows whether a key is set, never the key. Keys stay on your computer.

## Rotating keys

Rotating means replacing a key with a new one and deleting the old one. If an old key ever leaked, it stops working. Forge reminds you after 90 days with **Time to rotate**:

1. Make a new key on the provider's page.
2. Press **Paste new key** and save it.
3. Delete the old key on the provider's page.

**Remind me in 30 days** pushes the reminder back.

## Never

Never paste a key into a chat, an email, a document or a code file. If you did, rotate it.
