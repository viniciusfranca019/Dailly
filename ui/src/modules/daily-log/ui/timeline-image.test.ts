// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { Entry } from '@dailly/domain'
import { testEntryDeps, testSharedDeps } from '@shared/testing.js'
import { createApp } from 'vue'
import DailyLog from './DailyLog.vue'

/** C5 on the timeline: a saved entry with a pasted image shows it in its card. */
const IMG = `/api/images/${'a'.repeat(64)}.png`
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const entry = (body: string): Entry => ({
  id: 'e1',
  body,
  occurredAt: '2026-09-16T11:00:00.000Z',
  createdAt: '2026-09-16T11:00:00.000Z',
  updatedAt: '2026-09-16T11:00:00.000Z',
  labelIds: [],
  props: {},
})

describe('an entry with an image on the timeline', () => {
  it('C5: shows the image in the card, titled by the text', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const deps = { ...testSharedDeps({ now: '2026-09-16T12:00:00.000Z' }), ...testEntryDeps({ seed: [entry(`![print](${IMG})\nnota`)] }) }
    createApp(DailyLog, { deps }).mount(host)
    await settle()
    await settle()

    const card = host.querySelector<HTMLElement>('[data-testid="entry"]')!
    expect(card.querySelector('[data-testid="entry-title"]')?.textContent?.trim()).toBe('nota')
    const img = card.querySelector('img')
    expect(img?.getAttribute('src')).toBe(IMG)
    expect(img?.getAttribute('alt')).toBe('print')
  })
})
