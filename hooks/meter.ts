import type { DayUse, Limit, PromptCost } from '../types'

// Pure logic for the usage card: plan windows, weekly pace, rough cost, and
// the card drawn as one SVG image. No engine calls here, so it is easy to test.

// ---- plan windows ----

export type Window = {
  kind: string
  label: string // "5-hour limit", "Weekly limit", "Spend limit"
  used: number | null // percent used, 0 to 100+; null before a reading
  resets: string // "3h 20m", "Sun 12am", or ''
}

const LABELS: Record<string, string> = { five_hour: '5-hour limit', seven_day: 'Weekly limit', spend_limit: 'Spend limit' }
const ORDER = ['five_hour', 'seven_day', 'spend_limit']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

// When a window resets, as people read it: "38m", "3h 20m", "Sun 12am".
export const resetsIn = (resetsAt: string | undefined, now: number) => {
  if (resetsAt === undefined) return ''
  const at = Date.parse(resetsAt)
  if (Number.isNaN(at)) return ''
  const mins = Math.max(0, Math.round((at - now) / 60000))
  if (mins < 60) return `${mins}m`
  if (mins < 24 * 60) return `${Math.floor(mins / 60)}h ${mins % 60}m`
  const d = new Date(at)
  const h = d.getHours()
  return `${DAYS[d.getDay()]} ${h % 12 === 0 ? 12 : h % 12}${d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`
}

// The windows the account reports, in a fixed order. An account with none
// (an API key, or a plan that reports no limits) gets an empty list.
export const windows = (limits: readonly Limit[], now: number): Window[] =>
  [...limits]
    .sort((a, b) => (ORDER.indexOf(a.kind) + 1 || 99) - (ORDER.indexOf(b.kind) + 1 || 99))
    .map(l => ({ kind: l.kind, label: LABELS[l.kind] ?? l.kind, used: Math.round(l.percentUsed), resets: resetsIn(l.resetsAt, now) }))

// ---- weekly pace ----

export type Pace = { projected: number; status: 'spare' | 'track' | 'over' }

// The week's use so far carried on at the same rate to the reset: the percent
// of the weekly limit used by then. Null in a week's first 12 hours, when one
// busy sitting would read as a blown week, or without a reading.
export const weeklyPace = (limits: readonly Limit[], now: number): Pace | null => {
  const week = limits.find(l => l.kind === 'seven_day')
  const resets = Date.parse(week?.resetsAt ?? '')
  if (week === undefined || Number.isNaN(resets) || now >= resets) return null
  const elapsed = now - (resets - WEEK_MS)
  if (elapsed < 12 * 60 * 60 * 1000) return null
  const projected = Math.round((week.percentUsed / elapsed) * WEEK_MS)
  return { projected, status: projected > 105 ? 'over' : projected < 95 ? 'spare' : 'track' }
}

export const paceText = (pace: Pace | null) =>
  pace === null
    ? 'Weekly pace: too early in the week to tell'
    : pace.status === 'over'
      ? `Ahead of pace: about ${pace.projected}% of the weekly limit by the reset`
      : pace.status === 'track'
        ? `On track: about ${pace.projected}% of the weekly limit by the reset`
        : `Within limit: about ${pace.projected}% of the weekly limit by the reset`

// ---- rough cost ----

// Published Claude API list prices, US$ per million tokens (input, output,
// cache read); a cache write is 1.25x input, 2x for a one-hour write. The
// your plan or agreement may differ: this is a rough guide only.
// Most specific id first; unknown models are priced as Claude Opus 5.5.
const PRICES: ReadonlyArray<[RegExp, { input: number; output: number; read: number }]> = [
  [/(fable|mythos)-5-2/, { input: 8, output: 40, read: 0.2 }],
  [/(fable|mythos)-5-1/, { input: 10, output: 50, read: 0.25 }],
  [/(fable|mythos)-5/, { input: 10, output: 50, read: 1 }],
  [/opus-5-5/, { input: 4, output: 20, read: 0.2 }],
  [/opus-(5|4)/, { input: 5, output: 25, read: 0.5 }],
  [/sonnet-5-5/, { input: 2, output: 10, read: 0.1 }],
  [/sonnet-5/, { input: 2, output: 10, read: 0.2 }],
  [/sonnet-4/, { input: 3, output: 15, read: 0.3 }],
  [/haiku-5-5/, { input: 0.1, output: 0.5, read: 0.01 }],
  [/haiku-4/, { input: 1, output: 5, read: 0.1 }],
]

export type TurnTokens = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  ephemeral_1h_input_tokens?: number
  model?: string
}

// One model turn's rough cost at list prices, in US$.
export const estimateUsd = (u: TurnTokens) => {
  const price = PRICES.find(([re]) => re.test(u.model ?? ''))?.[1] ?? { input: 4, output: 20, read: 0.2 }
  const hour = u.ephemeral_1h_input_tokens ?? 0
  const fiveMin = Math.max(0, u.cache_creation_input_tokens - hour)
  return (u.input_tokens * price.input + u.output_tokens * price.output + u.cache_read_input_tokens * price.read + fiveMin * price.input * 1.25 + hour * price.input * 2) / 1e6
}

// A prompt's cost: Claude Code's own figure where it gave one, else the estimate.
export const promptUsd = (p: PromptCost | null) => (p === null ? null : p.usd ?? p.estUsd)

// "A$0.42", "<A$0.01", "A$128"
export const aud = (usd: number, rate: number) => {
  const amount = Math.max(0, usd * rate)
  if (amount > 0 && amount < 0.01) return '<A$0.01'
  return `A$${amount < 100 ? amount.toFixed(2) : Math.round(amount)}`
}

// ---- daily history ----

// The local day a moment falls on, "2026-11-25".
export const dayKey = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const lastDays = (history: Record<string, DayUse>, n: number, now: number) =>
  Array.from({ length: n }, (_, i) => {
    const day = dayKey(now - (n - 1 - i) * 24 * 60 * 60 * 1000)
    return { day, ...(history[day] ?? { usd: 0, prompts: 0 }) }
  })

export const sumDays = (days: readonly DayUse[]): DayUse =>
  days.reduce((a, d) => ({ usd: a.usd + d.usd, prompts: a.prompts + d.prompts }), { usd: 0, prompts: 0 })

// Adds to a day and drops days older than 90.
export const addToDay = (history: Record<string, DayUse>, now: number, add: Partial<DayUse>) => {
  const next = { ...history }
  const today = dayKey(now)
  const was = next[today] ?? { usd: 0, prompts: 0 }
  next[today] = { usd: was.usd + (add.usd ?? 0), prompts: was.prompts + (add.prompts ?? 0) }
  const oldest = dayKey(now - 90 * 24 * 60 * 60 * 1000)
  for (const day of Object.keys(next)) if (day < oldest) delete next[day]
  return next
}

// ---- the card ----

// A plain, professional card: one row per plan window (a slim bar, percent
// used, when it resets), the weekly pace under them, and the last prompt's and
// today's rough cost at the right. Light by default, dark when the system is.
// No logos or branding: the card names only what it measures.

const W = 960
const ROW = 22
const PAD = 14
const LABEL_X = 20
const BAR_X = 128
const STATS_W = 220
const BAR_W = W - BAR_X - 16 - 90 - 110 - 24 - STATS_W
const PCT_X = BAR_X + BAR_W + 14
const RESET_X = PCT_X + 90
const FONT = `font-family="'Segoe UI', system-ui, -apple-system, sans-serif"`

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Bar colour by how much of the window is used: blue, amber from 70%, red from 90%.
const level = (used: number) => (used >= 90 ? 'bad' : used >= 70 ? 'warn' : 'ok')

export type CardInput = { windows: Window[]; pace: Pace | null; lastPrompt: string | null; today: string }

export const cardSvg = ({ windows: rows, pace, lastPrompt, today }: CardInput) => {
  const lines = Math.max(1, rows.length) + 1 // the windows, then the pace line
  const H = PAD * 2 + lines * ROW + 4
  const body = rows.length === 0
    ? `<text x="${LABEL_X}" y="${PAD + 15}" class="muted" font-size="13">No plan limits reported for this account</text>`
    : rows
        .map((r, i) => {
          const cy = PAD + i * ROW + 11
          const used = r.used ?? 0
          const w = Math.max(0, Math.min(BAR_W, (BAR_W * used) / 100))
          return `<text x="${LABEL_X}" y="${cy + 4.5}" class="label" font-size="12.5" font-weight="600">${esc(r.label)}</text>
  <rect x="${BAR_X}" y="${cy - 4}" width="${BAR_W}" height="8" rx="4" class="track"/>
  ${w > 0 ? `<rect x="${BAR_X}" y="${cy - 4}" width="${Math.max(8, w)}" height="8" rx="4" class="fill-${level(used)}"/>` : ''}
  <text x="${PCT_X}" y="${cy + 4.5}" class="text" font-size="12.5" font-weight="600">${r.used === null ? '—' : `${r.used}% used`}</text>
  <text x="${RESET_X}" y="${cy + 4.5}" class="muted" font-size="12">${r.resets ? `Resets ${esc(r.resets)}` : ''}</text>`
        })
        .join('\n  ')
  const paceY = PAD + Math.max(1, rows.length) * ROW + 15
  const paceClass = pace === null ? 'muted' : pace.status === 'over' ? 'pace-over' : 'pace-ok'
  const dot = pace === null ? '' : `<circle cx="${LABEL_X + 4}" cy="${paceY - 4}" r="4" class="${pace.status === 'over' ? 'dot-over' : pace.status === 'track' ? 'dot-track' : 'dot-ok'}"/>`
  const statX = W - 16 - STATS_W
  const stat = (x: number, label: string, value: string) =>
    `<text x="${x}" y="${H / 2 - 6}" class="muted" font-size="11" font-weight="600" letter-spacing="0.6">${label}</text>
  <text x="${x}" y="${H / 2 + 14}" class="text" font-size="20" font-weight="700">${esc(value)}</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 2}" height="${H * 2}" ${FONT}>
  <style>
    .card{fill:#ffffff;stroke:#d9dee5}.track{fill:#e8ecf1}.label{fill:#33404f}.text{fill:#111827}.muted{fill:#5f6b7a}.rule{stroke:#e3e7ec}
    .fill-ok{fill:#2563eb}.fill-warn{fill:#d97706}.fill-bad{fill:#dc2626}
    .pace-ok{fill:#33404f}.pace-over{fill:#b45309}.dot-ok{fill:#16a34a}.dot-track{fill:#2563eb}.dot-over{fill:#d97706}
    @media (prefers-color-scheme: dark){
      .card{fill:#161b22;stroke:#2d333b}.track{fill:#2a313a}.label{fill:#c9d1d9}.text{fill:#f0f3f6}.muted{fill:#8b949e}.rule{stroke:#2d333b}
      .fill-ok{fill:#4c8dff}.fill-warn{fill:#f0a020}.fill-bad{fill:#f05252}.pace-ok{fill:#c9d1d9}.pace-over{fill:#f0a020}
    }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="10" class="card"/>
  ${body}
  ${rows.length === 0
    ? `<text x="${LABEL_X}" y="${paceY}" class="muted" font-size="12.5">Costs are rough, at Claude API list prices</text>`
    : `${dot}<text x="${LABEL_X + (pace === null ? 0 : 14)}" y="${paceY}" class="${paceClass}" font-size="12.5">${esc(paceText(pace))}</text>`}
  <line x1="${statX - 16}" y1="${PAD}" x2="${statX - 16}" y2="${H - PAD}" class="rule"/>
  ${stat(statX, 'LAST PROMPT', lastPrompt ?? '—')}
  ${stat(statX + STATS_W / 2, 'TODAY', today)}
</svg>`
}
