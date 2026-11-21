/**
 * A chart in a story carries the same ⋮ menu as everywhere else: save to
 * pocket, download, add to an investigation. The owner, 2026-11-20: "I
 * don't see the little dots neither in data stories nor in the data studio".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

// The widgets themselves fetch and draw; here only what is around them counts.
vi.mock('../../src/widgets/registry.js', () => ({
  resolveWidget: (type) => ({ name: `W-${type}`, props: ['config'], template: `<div class="drawn">${type}</div>` }),
}))

import WidgetRenderer from '../../src/widgets/WidgetRenderer.vue'

const CHART = {
  widget_type: 'pipeline',
  schema_version: 1,
  title: 'Contracts per country, 2023',
  data_params: { sources: [{ name: 'contracts', lang: 'sql', query: 'select 1' }], transform: '' },
  ui_params: { chart: 'bar_h', x: 'country', y: 'contracts' },
}

const pocket = () => JSON.parse(localStorage.getItem('gmr-pocket') || '[]')

async function openMenu(w) {
  await w.find('[data-testid="pocket-menu-btn"]').trigger('click')
  return w.find('[data-testid="pocket-menu"]')
}

describe('a widget in a story', () => {
  beforeEach(() => { localStorage.clear() })

  it.each(['pipeline', 'dq_chart', 'company_bidder_breakdown', 'atlas_map'])(
    'a %s chart carries the chart menu', async (type) => {
      const w = mount(WidgetRenderer, { props: { config: { ...CHART, widget_type: type } } })
      expect(w.find('.drawn').text()).toBe(type)
      const menu = await openMenu(w)
      expect(menu.find('[data-testid="pocket-save-btn"]').exists()).toBe(true)
      expect(menu.find('[data-testid="pocket-download-btn"]').exists()).toBe(true)
      expect(menu.find('[data-testid="pocket-add-investigation-btn"]').exists()).toBe(true)
      w.unmount()
    })

  it('pockets the chart under its title, as the widget it is, to go into another story', async () => {
    const w = mount(WidgetRenderer, { props: { config: CHART } })
    await (await openMenu(w)).find('[data-testid="pocket-save-btn"]').trigger('click')
    expect(w.find('[data-testid="pocket-name-input"]').element.value).toBe('Contracts per country, 2023')
    await w.find('[data-testid="pocket-confirm"]').trigger('click')
    const [item] = pocket()
    expect(item.name).toBe('Contracts per country, 2023')
    expect(item.widget_type).toBe('pipeline')
    expect(item.config.data_params).toEqual(CHART.data_params)
    expect(item.config.ui_params).toEqual(CHART.ui_params)
    expect(item.config.widget_type).toBeUndefined()
    w.unmount()
  })

  it('leaves a widget with a menu of its own (or no chart) as it is', () => {
    for (const type of ['graph_explorer', 'entity_nuts_map', 'contracts_table', 'entity_profile', 'chart_snapshot']) {
      const w = mount(WidgetRenderer, { props: { config: { widget_type: type } } })
      expect(w.find('.drawn').text()).toBe(type)
      expect(w.find('[data-testid="pocket-menu-btn"]').exists()).toBe(false)
      w.unmount()
    }
  })
})
