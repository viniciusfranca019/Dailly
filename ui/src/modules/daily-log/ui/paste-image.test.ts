// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { TEXT_ATTR } from '@capabilities/whiteboard/dom'
import { testEntryDeps, testSharedDeps } from '@shared/testing.js'
import { createApp } from 'vue'
import DailyLog from './DailyLog.vue'

/** Pasting a screenshot into a new entry (C1, C4). */
const SRC = `/api/images/${'a'.repeat(64)}.png`
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function mount(upload: (file: Blob) => Promise<string>) {
  const host = document.createElement('div')
  document.body.append(host)
  const deps = { ...testSharedDeps(), images: { upload }, ...testEntryDeps() }
  createApp(DailyLog, { deps }).mount(host)
  return host
}

function pasteScreenshot(host: HTMLElement) {
  const block = host.querySelector<HTMLElement>(`[${TEXT_ATTR}]`)!
  const file = new File([new Uint8Array([0x89, 0x50])], 'image.png', { type: 'image/png' })
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: () => '', items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] },
  })
  block.dispatchEvent(event)
  return file
}

describe('pasting a screenshot into the composer', () => {
  it('C1: uploads it and shows the image in the board', async () => {
    const upload = vi.fn(async () => SRC)
    const host = mount(upload)
    await settle()

    const file = pasteScreenshot(host)
    await settle()

    expect(upload).toHaveBeenCalledWith(file)
    expect(host.querySelector('[data-testid="board"] img')?.getAttribute('src')).toBe(SRC)
  })

  it('C4: when the upload fails, says so and puts no image in the board', async () => {
    const host = mount(async () => {
      throw new Error('só imagens PNG, JPEG, GIF ou WebP')
    })
    await settle()

    pasteScreenshot(host)
    await settle()

    expect(host.querySelector('[data-testid="board"] img')).toBeNull()
    expect(host.querySelector('[data-testid="error"]')?.textContent).toContain('só imagens PNG, JPEG, GIF ou WebP')
  })
})
