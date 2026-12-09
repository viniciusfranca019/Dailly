// @vitest-environment jsdom
/**
 * Pasting a screenshot (C1, C4, C6) and drawing the image block (C5).
 */
import { describe, expect, it, vi } from 'vitest'
import { WhiteboardDocument } from '@dailly/whiteboard-core'
import { BLOCK_ID_ATTR, TEXT_ATTR, mountWhiteboard, type MountOptions } from '@capabilities/whiteboard/dom'

const SRC = `/api/images/${'a'.repeat(64)}.png`

function mount(source: string, options: MountOptions = {}) {
  document.body.innerHTML = '<div id="wb"></div>'
  const container = document.querySelector('#wb') as HTMLElement
  const store = new WhiteboardDocument(source)
  mountWhiteboard(container, store, options)
  const textOf = (id: string) =>
    container.querySelector<HTMLElement>(`[${BLOCK_ID_ATTR}="${id}"] > .wb-row [${TEXT_ATTR}]`)!
  return { container, store, textOf }
}

/** A paste whose clipboard holds a file, as a screenshot tool leaves it. */
function pasteFile(el: HTMLElement, file: File, text = '') {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: () => text, items: [{ kind: 'file', type: file.type, getAsFile: () => file }] },
  })
  el.dispatchEvent(event)
  return event
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'image.png', { type: 'image/png' })

describe('the image block on screen', () => {
  it('C5: draws an <img> with the src and the alt, editable or not', () => {
    for (const editable of [true, false]) {
      const { container } = mount(`![print do erro](${SRC})`, { editable })
      const img = container.querySelector('img')!

      expect(img.getAttribute('src')).toBe(SRC)
      expect(img.getAttribute('alt')).toBe('print do erro')
    }
  })

  it('has no editable text: the caret never lands inside the image', () => {
    const { container } = mount(`![](${SRC})`)

    expect(container.querySelector(`.wb-image [${TEXT_ATTR}]`)).toBeNull()
  })
})

describe('pasting a screenshot', () => {
  it('C1: hands the file to pasteImage and puts the image block right below the caret block', async () => {
    const pasteImage = vi.fn(async () => SRC)
    const { store, textOf, container } = mount('primeiro\nsegundo', { pasteImage })
    const file = png()

    const event = pasteFile(textOf(store.blocks[0]!.id), file)
    await flush()

    expect(event.defaultPrevented).toBe(true)
    expect(pasteImage).toHaveBeenCalledWith(file)
    expect(store.toMarkdown()).toBe(['primeiro', `![](${SRC})`, 'segundo'].join('\n'))
    expect(container.querySelector('img')?.getAttribute('src')).toBe(SRC)
  })

  it('C4: inserts nothing when pasteImage answers no URL (refused or the API is down)', async () => {
    const { store, textOf } = mount('primeiro', { pasteImage: async () => undefined })

    pasteFile(textOf(store.blocks[0]!.id), png())
    await flush()

    expect(store.toMarkdown()).toBe('primeiro')
  })

  it('C6: without pasteImage, a pasted file falls back to the text, as before', async () => {
    const { store, textOf } = mount('')

    pasteFile(textOf(store.blocks[0]!.id), png(), 'texto')
    await flush()

    expect(store.toMarkdown()).toBe('texto')
  })

  it('C6: a file that is not an image goes the text way', async () => {
    const pasteImage = vi.fn(async () => SRC)
    const { store, textOf } = mount('', { pasteImage })

    pasteFile(textOf(store.blocks[0]!.id), new File(['x'], 'a.txt', { type: 'text/plain' }), 'texto')
    await flush()

    expect(pasteImage).not.toHaveBeenCalled()
    expect(store.toMarkdown()).toBe('texto')
  })

  it('C6: a paste carrying text and an image (a spreadsheet copy) pastes the text, as before', async () => {
    const pasteImage = vi.fn(async () => SRC)
    const { store, textOf } = mount('', { pasteImage })

    pasteFile(textOf(store.blocks[0]!.id), png(), 'linha copiada')
    await flush()

    expect(pasteImage).not.toHaveBeenCalled()
    expect(store.toMarkdown()).toBe('linha copiada')
  })

  it('C1: two screenshots pasted into the same empty line before either upload answers both land, in order', async () => {
    const answers: ((url: string) => void)[] = []
    const pasteImage = () => new Promise<string>((resolve) => answers.push(resolve))
    const { store, textOf } = mount('', { pasteImage })
    const line = textOf(store.blocks[0]!.id)
    const second = `/api/images/${'b'.repeat(64)}.png`

    pasteFile(line, png())
    pasteFile(line, png())
    answers[0]!(SRC)
    await flush()
    answers[1]!(second)
    await flush()

    expect(store.toMarkdown()).toBe(`![](${SRC})\n![](${second})`)
  })
})
