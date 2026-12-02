# Usage Meter for Claude Code

A Claude Code mod that shows, above where you type:

- Your plan limits (session and weekly) and how fast you're using them
- Your weekly pace: ahead, on track or behind
- A rough cost of your last prompt and of today

`/usage-meter` gives the same as text and opens a pane with today, the last 7 and 30 days, cost per day for 14 days, and your last 20 prompts.

## About the cost

The cost is a rough guide, not a bill. It's Claude Code's own estimate where it gives one, otherwise worked out from each response's token counts at the published Claude API list prices. Your plan or agreement may price differently. It's shown in AUD at a rate you set (default A$1.53 per US$) in `/config` under **usage-meter → AUD per US dollar**.

The mod makes no network calls. Usage is counted on your own computer and kept for 90 days.

## Install

In Claude Code (terminal, or the Code tab in Claude Desktop), run:

```
/plugin marketplace add Ashley-Pettit/claude-usage-meter
/plugin install usage-meter@usage-meter
```

Then restart Claude Code. To update later, run `/plugin marketplace update usage-meter`.

## More mods

- [villager-hp](https://github.com/Ashley-Pettit/villager-hp): your usage limits as an animated villager health card

## Licence

MIT
