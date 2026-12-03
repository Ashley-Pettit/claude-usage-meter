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

// "Sun 12am", "Mon 12:46pm"
const dayTime = (at: number) => {
  const d = new Date(at)
  const h = d.getHours()
  return `${DAYS[d.getDay()]} ${h % 12 === 0 ? 12 : h % 12}${d.getMinutes() ? `:${String(d.getMinutes()).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`
}

// When a window resets, as people read it: "38m", "3h 20m", "Sun 12am".
export const resetsIn = (resetsAt: string | undefined, now: number) => {
  if (resetsAt === undefined) return ''
  const at = Date.parse(resetsAt)
  if (Number.isNaN(at)) return ''
  const mins = Math.max(0, Math.round((at - now) / 60000))
  if (mins < 60) return `${mins}m`
  if (mins < 24 * 60) return `${Math.floor(mins / 60)}h ${mins % 60}m`
  return dayTime(at)
}

// The windows the account reports, in a fixed order. An account with none
// (an API key, or a plan that reports no limits) gets an empty list.
export const windows = (limits: readonly Limit[], now: number): Window[] =>
  [...limits]
    .sort((a, b) => (ORDER.indexOf(a.kind) + 1 || 99) - (ORDER.indexOf(b.kind) + 1 || 99))
    .map(l => ({ kind: l.kind, label: LABELS[l.kind] ?? l.kind, used: Math.round(l.percentUsed), resets: resetsIn(l.resetsAt, now) }))

// ---- weekly pace ----

// Whether the weekly limit lasts until its reset at this rate. When it won't:
// `runsOut` is when ("Sat 3pm", "in 5h") and `early` how long before the reset
// ("2 days", "10 hours"). "out" is a limit already used up.
export type Pace = { status: 'spare' | 'track' | 'over' | 'out'; runsOut: string; early: string }

const HOUR_MS = 60 * 60 * 1000

// An estimate, so to the nearest hour once it's an hour or more away.
const outAt = (at: number, now: number) => {
  const mins = Math.max(1, Math.round((at - now) / 60000))
  if (mins < 60) return `in ${mins}m`
  if (mins < 24 * 60) return `in ${Math.round(mins / 60)}h`
  return dayTime(Math.round(at / HOUR_MS) * HOUR_MS)
}

const span = (ms: number) => {
  const hours = Math.max(1, Math.round(ms / HOUR_MS))
  const [n, unit] = hours < 24 ? [hours, 'hour'] : [Math.round(hours / 24), 'day']
  return `${n} ${unit}${n === 1 ? '' : 's'}`
}

// The week's use so far carried on at the same rate. Within 5% of the limit
// either way counts as just lasting. Null in a week's first 12 hours, when one
// busy sitting would read as a blown week, or without a reading.
export const weeklyPace = (limits: readonly Limit[], now: number): Pace | null => {
  const week = limits.find(l => l.kind === 'seven_day')
  const resets = Date.parse(week?.resetsAt ?? '')
  if (week === undefined || Number.isNaN(resets) || now >= resets) return null
  if (week.percentUsed >= 100) return { status: 'out', runsOut: '', early: '' }
  const elapsed = now - (resets - WEEK_MS)
  if (elapsed < 12 * HOUR_MS) return null
  const projected = (week.percentUsed / elapsed) * WEEK_MS
  if (projected <= 105) return { status: projected < 95 ? 'spare' : 'track', runsOut: '', early: '' }
  const out = now + ((100 - week.percentUsed) / week.percentUsed) * elapsed
  return { status: 'over', runsOut: outAt(out, now), early: span(resets - out) }
}

export const paceText = (pace: Pace | null) =>
  pace === null
    ? 'Weekly pace: too early in the week to tell'
    : pace.status === 'out'
      ? 'Your weekly limit is used up until the reset'
      : pace.status === 'over'
        ? `At this rate your weekly limit runs out ${pace.runsOut}, ${pace.early} before the reset`
        : pace.status === 'track'
          ? 'At this rate your weekly limit only just lasts the week'
          : 'At this rate your weekly limit lasts the week, with some to spare'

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

// A calm, professional card in one strip. From the left: whether
// the weekly limit lasts, one row per plan window (icon, bar, percent used, a chip with
// when it resets), then the last prompt's and today's rough cost. Light by
// default, dark when the system is. Nothing on it moves. No logos or
// branding: the card names only what it measures.

const W = 960
const ROW = 26
const SIGN = { cx: 42, r: 21 }
const PACE_W = 216 // the sign and its words; the rows start here when there is a pace to show
const CHIP_W = 130
const VALUE_W = 78
const STATS_X = 758
const CHIP_X = STATS_X - 20 - CHIP_W
const VALUE_X = CHIP_X - VALUE_W
const BAR_H = 10
const FONT = `font-family="'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif"`

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Bar colour by how much of the window is used: blue, amber from 70%, red from 90%.
const level = (used: number) => (used >= 90 ? 'bad' : used >= 70 ? 'warn' : 'ok')

// A clock for the 5-hour window, a calendar for the week, a card for spend.
const icon = (kind: string, x: number, cy: number) => {
  const d =
    kind === 'seven_day'
      ? 'M 1.5,3 h 11 v 9.5 h -11 z M 1.5,6 h 11 M 4.5,1 v 3 M 9.5,1 v 3'
      : kind === 'spend_limit'
        ? 'M 1,3 h 12 v 8.5 h -12 z M 1,6 h 12 M 3.5,9 h 2.5'
        : 'M 7,1 a 6,6 0 1 0 0.01,0 z M 7,3.8 V 7 L 9.2,8.4'
  return `<path transform="translate(${x} ${cy - 7})" d="${d}" class="icon"/>`
}

const PACE_LEVEL = { spare: 'good', track: 'ok', over: 'warn', out: 'bad' }

// A tick, a warning or (too early to tell) a dash in a circle, and in words
// when the weekly limit runs out.
const paceSign = (pace: Pace | null, cy: number) => {
  const { cx, r } = SIGN
  const tone = pace === null ? 'none' : PACE_LEVEL[pace.status]
  const isShort = pace?.status === 'over' || pace?.status === 'out'
  const mark = pace === null ? 'M -6,0 H 6' : isShort ? 'M 0,-8.5 V 2 M 0,8 V 8.01' : 'M -7.5,0.5 L -2.5,5.5 L 7.5,-5'
  const [title, note] =
    pace === null
      ? ['Weekly pace', 'Too early to tell']
      : pace.status === 'out'
        ? ['Weekly limit used', 'Until the reset']
        : pace.status === 'over'
          ? [`Runs out ${pace.runsOut}`, `${pace.early} before reset`]
          : pace.status === 'track'
            ? ['Just lasts the week', 'Little to spare']
            : ['Lasts the week', 'With some to spare']
  return `<circle cx="${cx}" cy="${cy}" r="${r}" class="sign sign-${tone}"/>
  <path transform="translate(${cx} ${cy})" d="${mark}" class="mark sign-${tone}"/>
  <text x="${cx + r + 13}" y="${cy - 3}" class="${isShort ? `text-${tone}` : 'text'}" font-size="13.5" font-weight="600">${esc(title)}</text>
  <text x="${cx + r + 13}" y="${cy + 14}" class="muted" font-size="12">${esc(note)}</text>`
}

const row = (r: Window, cy: number, x: number) => {
  const barX = x + 110
  const barW = VALUE_X - 16 - barX
  const used = r.used ?? 0
  const w = used <= 0 ? 0 : Math.max(BAR_H, Math.min(barW, (barW * used) / 100))
  const tone = level(used)
  const top = cy - BAR_H / 2
  return `${icon(r.kind, x, cy)}
  <text x="${x + 22}" y="${cy + 4.5}" class="label" font-size="13" font-weight="600">${esc(r.label)}</text>
  <rect x="${barX}" y="${top}" width="${barW}" height="${BAR_H}" rx="${BAR_H / 2}" class="track"/>
  ${w > 0 ? `<rect x="${barX}" y="${top}" width="${w.toFixed(1)}" height="${BAR_H}" rx="${BAR_H / 2}" fill="url(#${tone})"/>` : ''}
  <text x="${VALUE_X}" y="${cy + 5}" class="${tone === 'ok' ? 'text' : `text-${tone}`}" font-size="15" font-weight="700">${r.used === null ? '—' : `${r.used}%<tspan class="muted" font-size="12" font-weight="400"> used</tspan>`}</text>
  ${r.resets
    ? `<rect x="${CHIP_X}" y="${cy - 10}" width="${CHIP_W}" height="20" rx="10" class="chip"/>
  <text x="${CHIP_X + CHIP_W / 2}" y="${cy + 4}" text-anchor="middle" class="muted" font-size="12">Resets ${/^\d/.test(r.resets) ? 'in ' : ''}${esc(r.resets)}</text>`
    : ''}`
}

export type CardInput = { windows: Window[]; pace: Pace | null; lastPrompt: string | null; today: string }

export const cardSvg = ({ windows: rows, pace, lastPrompt, today }: CardInput) => {
  const H = Math.max(72, rows.length * ROW + 20)
  const mid = H / 2
  // The pace is the weekly limit's: without one, the rows take its room.
  const hasWeek = rows.some(r => r.kind === 'seven_day')
  const rowsX = hasWeek ? PACE_W + 16 : 22
  const body = rows.length === 0
    ? `<text x="22" y="${mid - 3}" class="text" font-size="13.5" font-weight="600">No plan limits reported for this account</text>
  <text x="22" y="${mid + 15}" class="muted" font-size="12">Costs are rough, at Claude API list prices</text>`
    : rows.map((r, i) => row(r, mid + (i - (rows.length - 1) / 2) * ROW, rowsX)).join('\n  ')
  const rule = (x: number) => `<line x1="${x}" y1="16" x2="${x}" y2="${H - 16}" class="rule"/>`
  const stat = (x: number, label: string, value: string) =>
    `<text x="${x}" y="${mid - 8}" class="muted" font-size="12">${label}</text>
  <text x="${x}" y="${mid + 14}" class="text" font-size="19" font-weight="700">${esc(value)}</text>`
  const fade = (id: string) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="${id}-a"/><stop offset="1" class="${id}-b"/></linearGradient>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 2}" height="${H * 2}" ${FONT}>
  <style>
    .card-a{stop-color:#ffffff}.card-b{stop-color:#f6f8fb}.edge{stroke:#d6dce4}.rule{stroke:#e1e6ec}
    .track,.chip{fill:#e9edf2}.label{fill:#33404f}.text{fill:#111827}.muted{fill:#566271}
    .icon{fill:none;stroke:#566271;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
    .text-warn{fill:#a14a07}.text-bad{fill:#b91c1c}
    .ok-a{stop-color:#1d4ed8}.ok-b{stop-color:#4f8bf5}
    .sign{stroke-width:2;fill-opacity:0.1}.mark{fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
    .sign-good{stroke:#0f766e;color:#0f766e}.sign-ok{stroke:#1d4ed8;color:#1d4ed8}.sign-warn{stroke:#c2620a;color:#c2620a}.sign-bad{stroke:#b91c1c;color:#b91c1c}.sign-none{stroke:#8a96a3;color:#8a96a3}.sign{fill:currentColor}
    .warn-a{stop-color:#c2620a}.warn-b{stop-color:#eda13a}.bad-a{stop-color:#b91c1c}.bad-b{stop-color:#ea5a5a}
    @media (prefers-color-scheme: dark){
      .card-a{stop-color:#1c222b}.card-b{stop-color:#151a21}.edge{stroke:#2f3742}.rule{stroke:#2f3742}
      .track,.chip{fill:#2a323d}.label{fill:#cdd5de}.text{fill:#f1f4f8}.muted{fill:#9ba6b3}
      .icon{stroke:#9ba6b3}.text-warn{fill:#f5b04c}.text-bad{fill:#ff8585}
      .ok-a{stop-color:#3b7bf0}.ok-b{stop-color:#7db0ff}
      .sign-good{stroke:#4cc4b4;color:#4cc4b4}.sign-ok{stroke:#6ba4ff;color:#6ba4ff}.sign-warn{stroke:#f5b04c;color:#f5b04c}.sign-bad{stroke:#ff8585;color:#ff8585}.sign-none{stroke:#6b7683;color:#6b7683}
    }
  </style>
  <defs><linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="card-a"/><stop offset="1" class="card-b"/></linearGradient>${['ok', 'warn', 'bad'].map(fade).join('')}</defs>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="url(#card)" class="edge"/>
  ${hasWeek ? paceSign(pace, mid) + rule(PACE_W) : ''}
  ${body}
  ${rule(STATS_X)}
  ${stat(STATS_X + 20, 'Last prompt', lastPrompt ?? '—')}
  ${stat(STATS_X + 112, 'Today', today)}
</svg>`
}
