# Usage Meter for Claude Code

A Claude Code mod that shows your plan limits and a rough cost above where you type.

## Install

1. Open Claude Code, in the Claude desktop app's **Code** tab or in a terminal.
2. Copy this, paste it in and send it:

   ```
   Install the usage-meter plugin for me from the public GitHub repo Ashley-Pettit/claude-usage-meter by running: claude plugin install usage-meter --marketplace Ashley-Pettit/claude-usage-meter
   If the claude command isn't found on Windows, look for claude.exe in the Claude desktop app's folder (%APPDATA%\Claude\claude-code) and use that. Check it's installed, then tell me to restart Claude Code.
   ```

3. Approve the commands Claude asks to run.
4. Restart Claude Code. The usage card appears above where you type.

<details>
<summary>Install it yourself instead</summary>

**In a terminal:** type this into Claude Code, answer `y` to add the marketplace, then choose the user scope.

```
/plugin install usage-meter --marketplace Ashley-Pettit/claude-usage-meter
```

**In the desktop app:** click **+** next to the message box, then **Plugins**, then **Add marketplace**. Enter `Ashley-Pettit/claude-usage-meter`, then add `usage-meter`.

To update later, run `/plugin marketplace update usage-meter` in a terminal.

</details>

## What it shows

- Your plan limits (session and weekly) and how fast you're using them
- Whether your weekly limit lasts until the reset at this rate and, if not, when it runs out
- A rough cost of your last prompt and of today

`/usage-meter` gives the same as text and opens a pane with today, the last 7 and 30 days, cost per day for 14 days, and your last 20 prompts.

## About the cost

The cost is a rough guide, not a bill. It's Claude Code's own estimate where it gives one, otherwise worked out from each response's token counts at the published Claude API list prices. Your plan or agreement may price differently. It's shown in AUD at a rate you set (default A$1.53 per US$) in `/config` under **usage-meter → AUD per US dollar**.

The mod makes no network calls. Usage is counted on your own computer and kept for 90 days.

## More mods

- [villager-hp](https://github.com/Ashley-Pettit/villager-hp): your usage limits as an animated villager health card

## Licence

MIT
