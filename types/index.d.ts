// A plan usage window as Claude Code reports it: five_hour, seven_day or a gateway's spend_limit.
export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

// One prompt's rough cost at API list prices, in US$. `usd` is Claude Code's
// own figure where it keeps one; `estUsd` is worked out from the token counts.
export type PromptCost = { at: number; usd?: number; estUsd: number }

// One local day's totals: rough cost (US$) and prompts.
export type DayUse = { usd: number; prompts: number }

declare module 'claude-code' {
  interface PluginState {
    'claude-usage-meter': {
      // The plan's usage windows from the last response.
      limits: Limit[]
      // The clock, ticked each minute so reset countdowns move.
      now: number
      // The prompt in progress or last finished; null before the first.
      lastPrompt: PromptCost | null
      // Claude Code's session cost (US$) when the prompt was sent.
      costAtSend: number | null
      // Claude Code's session cost (US$) at the last measure.
      lastCostSeen: number | null
      // Totals per local day ("2026-11-25"), kept 90 days.
      history: Record<string, DayUse>
      // The last 20 finished prompts, newest first.
      recent: PromptCost[]
    }
  }
}
