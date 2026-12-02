# Claude Usage Meter

A Claude Code mod that shows, above where you type:

- Your plan limits (session and weekly) and how fast you're using them
- Your weekly pace: ahead, on track or behind
- A rough cost of your last prompt and of today

`/usage-meter` gives the same as text and opens a pane with today, the last 7 and 30 days, cost per day for 14 days, and your last 20 prompts.

## About the cost

The cost is a rough guide, not a bill. It's Claude Code's own estimate where it gives one, otherwise worked out from each response's token counts at the published Claude API list prices. Your plan or agreement may price differently. It's shown in AUD at a rate you set (default A$1.53 per US$) in `/config` under **claude-usage-meter → AUD per US dollar**.

The mod makes no network calls. Usage is counted on your own computer and kept for 90 days.

## Install

1. Clone this repo.
2. In Claude Code, run `/plugin marketplace add <path to>/claude-usage-meter`, then `/plugin install claude-usage-meter@claude-usage-meter`.

## Licence

MIT

## Moving to its own repo

This branch lives in villager-hp for now because the claude-usage-meter repo doesn't exist yet. To move it:

1. On GitHub, create an empty public repo called `claude-usage-meter` (no README).
2. Push this branch to it as `main`:
   `git push https://github.com/Ashley-Pettit/claude-usage-meter claude-usage-meter:main`
3. Delete the `claude-usage-meter` branch from villager-hp.
4. Submit the new repo to Anthropic's plugin directory.
