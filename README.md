# Usage Meter for Claude Code

Shows how much of your Claude plan you've used, and roughly what it's worth, right above where you type.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/card-dark.png">
  <img src="docs/card-light.png" width="960" alt="The usage card: the weekly limit lasts the week, 38% of the 5-hour limit and 31% of the weekly limit used, when each resets, and the cost of the last prompt and today">
</picture>

## Get started (ask Claude to do it)

You need the [Claude desktop app](https://claude.ai/download) on a Windows PC or Mac, and any paid Claude plan (the free plan doesn't include the **Code** tab).

1. Open the Claude desktop app and go to the **Code** tab.
2. Copy this, paste it in and send it:

   ```
   Install the usage-meter plugin for me from https://github.com/Ashley-Pettit/claude-usage-meter
   Read the README and follow the "Notes for Claude" section.
   ```

3. Claude asks before it runs anything. Approve it to carry on.
4. When it says it's finished, close Claude completely and open it again.

That's it. The usage card appears above where you type in the **Code** tab.

## What it shows

- Your plan limits (session and weekly) and how fast you're using them
- Whether your weekly limit lasts until the reset at this rate and, if not, when it runs out
- A rough cost of your last prompt and of today

The card changes as you use more. It follows your light or dark setting.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/states-dark.png">
  <img src="docs/states-light.png" width="960" alt="Three cards: the weekly limit just lasts the week; it runs out Thursday 7pm, 2 days before the reset; and it is used up until the reset">
</picture>

The pictures use example values.

Want more detail? Type `/usage-meter`.

---

# The nerdy bit

Everything below is for people who want to do it by hand or know how it works.

## Notes for Claude

If someone asked you to install this for them, do it in this order:

1. Find Claude Code's command. Try `claude`, then `~/.local/bin/claude`. On Windows also look for `claude.exe` in `%APPDATA%\Claude\claude-code`, which is the desktop app's own copy.
2. Run `claude plugin install usage-meter --marketplace Ashley-Pettit/claude-usage-meter`.
3. Check it's there with `claude plugin list`.
4. Ask them to close Claude completely and open it again.

## Install by hand

**In a terminal:** type this into Claude Code, answer `y` to add the marketplace, then choose the user scope.

```
/plugin install usage-meter --marketplace Ashley-Pettit/claude-usage-meter
```

**In the desktop app:** click **+** next to the message box, then **Plugins**, then **Add marketplace**. Enter `Ashley-Pettit/claude-usage-meter`, then add `usage-meter`.

To update later, run `/plugin marketplace update usage-meter` in a terminal.

## The usage pane

`/usage-meter` gives the same as text and opens a pane with today, the last 7 and 30 days, cost per day for 14 days, and your last 20 prompts.

## About the cost

The cost is a rough guide, not a bill. It's Claude Code's own estimate where it gives one, otherwise worked out from each response's token counts at the published Claude API list prices. Your plan or agreement may price differently. It's shown in AUD at a rate you set (default A$1.53 per US$) in `/config` under **usage-meter → AUD per US dollar**.

The mod makes no network calls. Usage is counted on your own computer and kept for 90 days.

## More mods

- [villager-hp](https://github.com/Ashley-Pettit/villager-hp): your usage limits as an animated villager health card

## Licence

MIT
