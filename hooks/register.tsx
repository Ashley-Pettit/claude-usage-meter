import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { DayUse, Limit, PromptCost } from '../types'
import { addToDay, aud, cardSvg, dayKey, estimateUsd, lastDays, paceText, promptUsd, sumDays, weeklyPace, windows } from './meter'

// Claude usage: plan limits, weekly pace and a
// rough AUD cost per prompt and per day. It reads only Claude Code's own usage
// figures; it reads no prompts or files and makes no network calls.

const limitsAtom = atom({ plugin: 'claude-usage-meter', key: 'limits' } as const, [] as Limit[])
const nowAtom = atom({ plugin: 'claude-usage-meter', key: 'now' } as const, 0)
const lastPromptAtom = atom({ plugin: 'claude-usage-meter', key: 'lastPrompt' } as const, null as PromptCost | null)
const costAtSendAtom = atom({ plugin: 'claude-usage-meter', key: 'costAtSend' } as const, null as number | null)
const lastCostSeenAtom = atom({ plugin: 'claude-usage-meter', key: 'lastCostSeen' } as const, null as number | null)
const historyAtom = atom({ plugin: 'claude-usage-meter', key: 'history' } as const, {} as Record<string, DayUse>)
const recentAtom = atom({ plugin: 'claude-usage-meter', key: 'recent' } as const, [] as PromptCost[])

const PANE = 'claude-usage-meter'
const HISTORY_KEY = 'usageByDay'
const RECENT_KEY = 'recentPrompts'

// Adds to today's totals, in the store (shared by every session) and on screen.
async function addToToday($: EngineInterface, add: Partial<DayUse>)
{
  const kept = await $.store.get(HISTORY_KEY).catch(() => undefined)
  const history = addToDay(kept !== null && typeof kept === 'object' ? (kept as Record<string, DayUse>) : {}, Date.now(), add)
  await $.store.set(HISTORY_KEY, history).catch(() => undefined)
  await update($, historyAtom, () => history)
}

// Claude Code's own running cost for the session (US$), where it keeps one.
async function sessionUsd($: EngineInterface)
{
  return (await $.session.usage().catch(() => null))?.cost?.usd
}

export const register: Register = (on, options) =>
{
  const rate = typeof options.audPerUsd === 'number' && options.audPerUsd > 0 ? options.audPerUsd : 1.53
  const money = (usd: number | null) => (usd === null ? null : aud(usd, rate))

  on('session.start', async ($, e, next) =>
  {
    const started = await next(e)
    await $.command.register({ name: 'usage-meter', description: 'Claude usage: plan limits, weekly pace, and rough AUD cost per prompt and per day' })
    const usage = await $.session.usage()
    await update($, limitsAtom, () => usage.rateLimits)
    await update($, lastCostSeenAtom, () => usage.cost?.usd ?? null)
    await update($, nowAtom, () => Date.now())
    const history = await $.store.get(HISTORY_KEY).catch(() => undefined)
    if (history !== null && typeof history === 'object') await update($, historyAtom, () => history as Record<string, DayUse>)
    const recent = await $.store.get(RECENT_KEY).catch(() => undefined)
    if (Array.isArray(recent)) await update($, recentAtom, () => recent as PromptCost[])
    // Tick each minute so the reset countdowns move.
    $.clock.every(60_000, () =>
    {
      void update($, nowAtom, () => Date.now())
    })
    return started
  })

  // A new prompt: file the last one under recent prompts, then start counting.
  on('prompt.submit', async ($, e, next) =>
  {
    const result = await next(e)
    try
    {
      const finished = await read($, lastPromptAtom)
      if (finished !== null)
      {
        const recent = [finished, ...(await read($, recentAtom))].slice(0, 20)
        await update($, recentAtom, () => recent)
        await $.store.set(RECENT_KEY, recent).catch(() => undefined)
      }
      await update($, lastPromptAtom, () => ({ at: Date.now(), estUsd: 0 }))
      // No figure yet (a new chat, before its first reply) is a cost of nothing so far.
      const usd = await sessionUsd($)
      await update($, costAtSendAtom, () => usd ?? 0)
      await addToToday($, { prompts: 1 })
    }
    catch
    {
      // Never hold up a prompt over a counter.
    }
    return result
  })

  // Each model turn (subagents included) adds its rough cost to the prompt.
  on('turn.complete', async ($, e, next) =>
  {
    const u = e.usage
    if (u !== undefined)
    {
      const est = estimateUsd(u)
      await update($, lastPromptAtom, p => (p === null ? p : { ...p, estUsd: p.estUsd + est }))
      // Where Claude Code keeps no cost (cloud sessions), the day takes the estimate.
      if ((await sessionUsd($)) === undefined) await addToToday($, { usd: est })
    }
    if (e.agentId === undefined)
    {
      const sent = await read($, costAtSendAtom)
      const usd = await sessionUsd($)
      if (sent !== null && usd !== undefined) await update($, lastPromptAtom, p => (p === null ? p : { ...p, usd: Math.max(0, usd - sent) }))
    }
    return next(e)
  })

  // Fresh limits after each turn; Claude Code's cost, where it keeps one, goes to the day.
  on('session.measure', async ($, e, next) =>
  {
    await update($, limitsAtom, () => e.rateLimits)
    await update($, nowAtom, () => Date.now())
    const usd = e.cost?.usd
    if (usd !== undefined)
    {
      const seen = await read($, lastCostSeenAtom)
      if (seen !== null && usd > seen) await addToToday($, { usd: usd - seen })
      await update($, lastCostSeenAtom, () => usd)
      const sent = await read($, costAtSendAtom)
      if (sent !== null) await update($, lastPromptAtom, p => (p === null ? p : { ...p, usd: Math.max(0, usd - sent) }))
    }
    return next(e)
  })

  on('command.run', { command: 'usage-meter' }, async $ =>
  {
    const now = Date.now()
    const limits = await read($, limitsAtom)
    const history = await read($, historyAtom)
    const lines = [
      ...windows(limits, now).map(w => `${w.label}: ${w.used ?? '—'}% used${w.resets ? `, resets ${w.resets}` : ''}`),
      ...(limits.length === 0 ? ['No plan limits reported for this account.'] : []),
      paceText(weeklyPace(limits, now)),
      `Last prompt: about ${money(promptUsd(await read($, lastPromptAtom))) ?? '—'}`,
      `Today: about ${aud(history[dayKey(now)]?.usd ?? 0, rate)}, last 7 days: about ${aud(sumDays(lastDays(history, 7, now)).usd, rate)}`,
      'Costs are rough, at Claude API list prices, and are not a bill.',
    ]
    await $.ui.open({ id: PANE, title: 'Claude usage', focus: true, closeOnEscape: true }).catch(() => undefined)
    return { text: lines.join('\n') }
  })

  // The card above the prompt: one image on every surface that draws one,
  // text rows in the terminal.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) =>
  {
    const below = await next(e)
    if (e.props.hasSurvey) return below
    const now = (await read($, nowAtom)) || Date.now()
    const limits = await read($, limitsAtom)
    const rows = windows(limits, now)
    const pace = weeklyPace(limits, now)
    const last = money(promptUsd(await read($, lastPromptAtom)))
    const today = aud((await read($, historyAtom))[dayKey(now)]?.usd ?? 0, rate)
    const elements = $.ui.resolve(e)
    const alt = [...rows.map(r => `${r.label} ${r.used ?? 'unknown'}% used`), paceText(pace), `last prompt about ${last ?? 'none yet'}`, `today about ${today}`].join(', ')

    if (e.surface !== 'terminal' && 'Svg' in elements)
    {
      const { Box, Svg } = elements
      return (
        <Box flexDirection="column">
          {below}
          <Svg key={`cum-${rows.length}-${pace?.status ?? 'none'}`} source={cardSvg({ windows: rows, pace, lastPrompt: last, today })} alt={`Claude usage: ${alt}`} />
        </Box>
      )
    }

    const { Box, Text } = elements
    const bar = (used: number) => '█'.repeat(Math.round(Math.min(100, used) / 5)).padEnd(20, '░')
    return (
      <Box flexDirection="column">
        {below}
        {...rows.map(r => (
          <Box key={r.kind} flexDirection="row" gap={1}>
            <Text bold>{r.label.padEnd(13)}</Text>
            <Text color={(r.used ?? 0) >= 90 ? 'red' : (r.used ?? 0) >= 70 ? 'yellow' : 'blue'}>{bar(r.used ?? 0)}</Text>
            <Text>{`${r.used ?? '—'}% used`}</Text>
            <Text dimColor>{r.resets ? `resets ${r.resets}` : ''}</Text>
          </Box>
        ))}
        <Text dimColor>{`${paceText(pace)} · Last prompt ${last ?? '—'} · Today ${today} (rough, list prices)`}</Text>
      </Box>
    )
  })

  // The pane /usage-meter opens: today, 7 and 30 days, cost per day, recent prompts.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) =>
  {
    const { Box, Text } = $.ui.resolve(e)
    const now = Date.now()
    const history = await read($, historyAtom)
    const recent = await read($, recentAtom)
    const days = lastDays(history, 14, now)
    const isTerminal = e.surface === 'terminal'
    const tile = (key: string, label: string, use: DayUse) => (
      <Box key={key} flexDirection="column" flexGrow={1} paddingX={1} borderStyle={isTerminal ? undefined : 'round'}>
        <Text size="caption" weight="bold" dimColor>{label.toUpperCase()}</Text>
        <Text size="heading" weight="bold">{aud(use.usd, rate)}</Text>
        <Text size="caption" dimColor>{`${use.prompts} prompt${use.prompts === 1 ? '' : 's'}`}</Text>
      </Box>
    )
    const max = Math.max(1e-9, ...days.map(d => d.usd))
    const dayName = (day: string) =>
    {
      const d = new Date(`${day}T12:00:00`)
      return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`
    }
    const time = (ms: number) => new Date(ms).toTimeString().slice(0, 5)
    return (
      <Box flexDirection="column" gap={1} paddingX={isTerminal ? 0 : 1}>
        <Box key="tiles" flexDirection="row" gap={1}>
          {tile('today', 'Today', days[days.length - 1] ?? { usd: 0, prompts: 0 })}
          {tile('week', 'Last 7 days', sumDays(days.slice(-7)))}
          {tile('month', 'Last 30 days', sumDays(lastDays(history, 30, now)))}
        </Box>
        <Box key="days" flexDirection="column">
          <Text size="caption" weight="bold" dimColor>LAST 14 DAYS</Text>
          {...days.map(d => (
            <Box key={`day:${d.day}`} flexDirection="row" gap={1}>
              <Text tabular>{dayName(d.day).padEnd(9)}</Text>
              <Text color="blue">{'█'.repeat(Math.round((d.usd / max) * 24)) || '·'}</Text>
              <Text tabular>{` ${aud(d.usd, rate)}`}</Text>
            </Box>
          ))}
        </Box>
        <Box key="recent" flexDirection="column">
          <Text size="caption" weight="bold" dimColor>RECENT PROMPTS</Text>
          {recent.length === 0 ? (
            <Text dimColor>None finished yet in this period.</Text>
          ) : (
            <Box flexDirection="column">
              {...recent.map((p, i) => (
                <Box key={`recent:${p.at}:${i}`} flexDirection="row" justifyContent="space-between">
                  <Text tabular dimColor>{`${dayKey(p.at)} ${time(p.at)}`}</Text>
                  <Text tabular>{aud(promptUsd(p) ?? 0, rate)}</Text>
                </Box>
              ))}
            </Box>
          )}
        </Box>
        <Text key="note" size="caption" dimColor>{`Rough cost at Claude API list prices, at A$${rate} per US$ (change it in /config). Your plan or agreement may price differently. Not a bill. Counted on this computer, kept 90 days.`}</Text>
      </Box>
    )
  })
}
