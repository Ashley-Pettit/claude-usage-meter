import { expect, test } from 'claude-code/testing'

import { addToDay, aud, cardSvg, estimateUsd, lastDays, paceText, promptUsd, resetsIn, sumDays, weeklyPace, windows } from './meter'

const NOW = Date.parse('2026-11-25T02:00:00Z')
const DAY = 864e5
const week = (used: number, daysLeft: number) => ({ kind: 'seven_day', percentUsed: used, resetsAt: new Date(NOW + daysLeft * DAY).toISOString() })

test('windows: in a fixed order, with percent used and when each resets', () => {
  const rows = windows([week(42, 4), { kind: 'five_hour', percentUsed: 12.6, resetsAt: new Date(NOW + 200 * 60000).toISOString() }], NOW)
  expect(rows.map(r => [r.label, r.used, r.resets])).toEqual([
    ['5-hour limit', 13, '3h 20m'],
    ['Weekly limit', 42, rows[1]?.resets ?? ''],
  ])
  expect(windows([], NOW)).toEqual([])
  expect(resetsIn(undefined, NOW)).toBe('')
})

test('pace: lasts, only just lasts, runs out early, used up, and too early to tell', () => {
  expect(weeklyPace([week(43, 4)], NOW)?.status).toBe('track')
  // 70% in 3 days: the last 30% goes in about 31 hours, 2.7 days before the reset.
  const over = weeklyPace([week(70, 4)], NOW)
  expect(over?.status).toBe('over')
  expect(over?.runsOut).toMatch(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d+(:30)?(am|pm)$/)
  expect(over?.early).toBe('3 days')
  expect(paceText(over)).toMatch(/runs out .+, 3 days before the reset/)
  // Nearly gone: hours, not a day.
  expect(weeklyPace([week(90, 4)], NOW)?.runsOut).toBe('in 8h')
  expect(weeklyPace([week(100, 6.8)], NOW)?.status).toBe('out')
  expect(weeklyPace([week(20, 4)], NOW)?.status).toBe('spare')
  expect(weeklyPace([week(5, 6.8)], NOW)).toBeNull()
  expect(weeklyPace([], NOW)).toBeNull()
})

test('cost: list prices per model, Claude Code figure first, AUD at the set rate', () => {
  const usd = estimateUsd({ input_tokens: 4, output_tokens: 163, cache_read_input_tokens: 394931, cache_creation_input_tokens: 5, model: 'claude-opus-5-5' })
  expect(aud(usd, 1.53)).toBe('A$0.13')
  expect(aud(0.001, 1.53)).toBe('<A$0.01')
  expect(aud(0, 1.53)).toBe('A$0.00')
  expect(promptUsd({ at: 0, estUsd: 0.1, usd: 0.2 })).toBe(0.2)
  expect(promptUsd({ at: 0, estUsd: 0.1 })).toBe(0.1)
  expect(promptUsd(null)).toBeNull()
})

test('history: days add up and older than 90 days are dropped', () => {
  let h = addToDay({ '2020-01-01': { usd: 9, prompts: 9 } }, NOW, { usd: 0.5, prompts: 1 })
  h = addToDay(h, NOW, { usd: 0.25 })
  expect(h['2020-01-01']).toBeUndefined()
  expect(sumDays(lastDays(h, 7, NOW))).toEqual({ usd: 0.75, prompts: 1 })
})

test('card: plain, no branding, light and dark, limits or a note when there are none', () => {
  const svg = cardSvg({ windows: windows([week(42, 4)], NOW), pace: weeklyPace([week(42, 4)], NOW), lastPrompt: 'A$0.13', today: 'A$1.20' })
  expect(svg).toMatch(/Weekly limit/)
  expect(svg).toMatch(/42%<tspan[^>]*> used/)
  expect(svg).toMatch(/Last prompt/)
  expect(svg).toMatch(/A\$0\.13/)
  expect(svg).toMatch(/prefers-color-scheme: dark/)
  expect(svg).toMatch(/Just lasts the week/)
  expect(svg).not.toMatch(/<animate/)
  expect(svg).not.toMatch(/villager|HP|Logan/i)
  const none = cardSvg({ windows: [], pace: null, lastPrompt: null, today: 'A$0.00' })
  expect(none).toMatch(/No plan limits reported/)
  expect(none).not.toMatch(/Weekly pace/)
  // A spend limit alone has no weekly pace to show.
  const spend = cardSvg({ windows: windows([{ kind: 'spend_limit', percentUsed: 30 }], NOW), pace: null, lastPrompt: null, today: 'A$0.00' })
  expect(spend).not.toMatch(/Weekly pace/)
})
