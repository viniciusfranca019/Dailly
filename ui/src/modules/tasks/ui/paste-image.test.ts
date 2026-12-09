// @vitest-environment jsdom
import { TEXT_ATTR } from '@capabilities/whiteboard/dom'
import { SEED_BOARD } from '@dailly/tasks-core'
import { inMemoryTaskStore } from '@dailly/tasks-core/testing'
import type { TasksPort } from '@shared'
import { testSharedDeps } from '@shared/testing.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, type App } from 'vue'
import Tasks from './Tasks.vue'

/** Pasting a screenshot into a task's body and into a comment (C1, C4). */
const SRC = `/api/images/${'a'.repeat(64)}.png`
const settle = async () => {
  for (let n = 0; n < 4; n += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

let app: App | undefined
afterEach(() => {
  localStorage.clear()
  app?.unmount()
  document.body.innerHTML = ''
})

async function mountWithT1(upload: (file: Blob) => Promise<string>) {
  let n = 0
  const store = inMemoryTaskStore({ newId: () => `id-${(n += 1)}`, now: () => '2026-11-05T17:31:00.000Z' })
  await store.create({ boardId: SEED_BOARD.id, title: 'Chamar o encanador', statusId: 'todo' })
  const tasks = new Proxy({} as TasksPort, {
    get: (_target, name: string) => (...args: unknown[]) => (store as never as Record<string, (...a: unknown[]) => unknown>)[name]!(...args),
  })
  const host = document.createElement('div')
  document.body.append(host)
  app = createApp(Tasks, { deps: { ...testSharedDeps(), images: { upload }, tasks } })
  app.mount(host)
  await settle()
  const card = [...host.querySelectorAll<HTMLElement>('section li')].find((li) => li.textContent?.includes('T-1'))!
  card.click()
  await settle()
  return host
}

const panel = (host: HTMLElement) => host.querySelector<HTMLElement>('[role="dialog"]')!
const comments = (host: HTMLElement) => panel(host).querySelector<HTMLElement>('section[aria-label="Comentários"]')!
const bodyBlock = (host: HTMLElement) =>
  [...panel(host).querySelectorAll<HTMLElement>(`[${TEXT_ATTR}]`)].find((el) => !comments(host).contains(el))!
const commentBlock = (host: HTMLElement) =>
  comments(host).querySelector<HTMLElement>(`[data-testid="comment-editor"] [${TEXT_ATTR}]`)!

function pasteScreenshot(target: HTMLElement): File {
  const file = new File([new Uint8Array([0x89, 0x50])], 'image.png', { type: 'image/png' })
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: () => '', items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }] },
  })
  target.dispatchEvent(event)
  return file
}

describe('pasting a screenshot in the Tasks panel', () => {
  it('C1: in the task body, uploads it and shows the image', async () => {
    const upload = vi.fn(async () => SRC)
    const host = await mountWithT1(upload)

    const file = pasteScreenshot(bodyBlock(host))
    await settle()

    expect(upload).toHaveBeenCalledWith(file)
    const images = [...panel(host).querySelectorAll('img')].filter((img) => !comments(host).contains(img))
    expect(images.map((img) => img.getAttribute('src'))).toEqual([SRC])
  })

  it('C1: in the comment editor, uploads it and shows the image', async () => {
    const host = await mountWithT1(async () => SRC)

    pasteScreenshot(commentBlock(host))
    await settle()

    expect(comments(host).querySelector('[data-testid="comment-editor"] img')?.getAttribute('src')).toBe(SRC)
  })

  it('C4: a failed upload says so in the panel and leaves no image', async () => {
    const host = await mountWithT1(async () => {
      throw new Error('só imagens PNG, JPEG, GIF ou WebP')
    })

    pasteScreenshot(bodyBlock(host))
    await settle()

    expect(panel(host).querySelector('img')).toBeNull()
    expect(panel(host).textContent).toContain('só imagens PNG, JPEG, GIF ou WebP')
  })
})
