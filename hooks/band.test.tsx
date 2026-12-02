import type { On, RenderElement } from 'claude-code'
import { expect, test } from 'claude-code/testing'

const BAND = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 24, bodyColumns: 100, scroll: { offset: 0, bodyRows: 24 }, view: {} }

const statusRow = (on: On) =>
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return h(Text, {}, 'status row') as RenderElement
  })

test('desktop: one card image above the prompt, with what was there kept', async ($, on) => {
  statusRow(on)
  const ui = await $.ui.mount({ plugin: 'claude-usage-meter', surface: 'desktop', component: 'AbovePrompt', props: BAND })
  expect(String((await ui.find({ type: 'Svg' }))?.props.alt)).toMatch(/Claude usage/)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  expect(await ui.find({ text: 'status row' })).toBeDefined()
})

test('terminal: text rows, no image', async ($, on) => {
  statusRow(on)
  const ui = await $.ui.mount({ plugin: 'claude-usage-meter', surface: 'terminal', component: 'AbovePrompt', props: BAND })
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /Last prompt/ })).toBeDefined()
})

test('/usage-meter: limits, pace and rough cost as text, and says it is not a bill', async ($, on) => {
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  const out = (await $.command.run({ command: 'usage-meter', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as never)) as { text?: string }
  expect(out.text).toMatch(/No plan limits reported/)
  expect(out.text).toMatch(/Last prompt: about —/)
  expect(out.text).toMatch(/not a bill/)
})
