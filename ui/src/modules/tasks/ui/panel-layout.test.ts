// @vitest-environment jsdom
import type { TaskStore } from '@dailly/tasks-core'
import { inMemoryTaskStore } from '@dailly/tasks-core/testing'
import type { TasksPort } from '@shared'
import { testSharedDeps } from '@shared/testing.js'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp, type App } from 'vue'
import Tasks from './Tasks.vue'

/**
 * A long body must not spill over Salvar and the comments (KON-116's panel).
 *
 * The panel's content is a flex column that scrolls. A flex item shrinks by
 * default, and only `min-height: auto` keeps it at its content's height; the
 * body's `min-h-40` replaces that floor with 10rem, so a long body was
 * squeezed to 10rem and its text painted over what comes after it. jsdom
 * computes no layout, so this checks the rule that prevents it: no child of
 * the scrolling column may shrink.
 */
const settle = async () => {
  for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

let app: App | undefined
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

async function openPanel(): Promise<HTMLElement> {
  const store: TaskStore = inMemoryTaskStore({ newId: () => 'id-1', now: () => '2026-12-17T12:00:00.000Z' })
  await store.create({ boardId: 'tasks', title: 'Card longo', statusId: 'todo' })
  const tasks: TasksPort = {
    boards: () => store.boards(),
    createBoard: (input) => store.createBoard(input),
    updateBoard: (id, patch) => store.updateBoard(id, patch),
    board: (boardId) => store.board(boardId),
    create: (input) => store.create(input),
    update: (key, patch) => store.update(key, patch),
    delete: (key) => store.delete(key),
    comments: (key) => store.comments(key),
    addComment: (key, body) => store.addComment(key, body),
    deleteComment: async (key, id) => (await store.deleteComment(key, id)) === 'deleted',
    addStatus: (boardId, input) => store.addStatus(boardId, input),
    updateStatus: (id, patch) => store.updateStatus(id, patch),
    deleteStatus: (id, moveTo) => store.deleteStatus(id, moveTo),
    search: (text) => store.search(text),
  }
  const host = document.createElement('div')
  document.body.append(host)
  app = createApp(Tasks, { deps: { ...testSharedDeps(), tasks } })
  app.mount(host)
  await settle()
  const card = [...host.querySelectorAll<HTMLElement>('section li')].find((li) => li.textContent?.includes('Card longo'))
  card!.click()
  await settle()
  return host.querySelector<HTMLElement>('[role="dialog"]')!
}

describe('the task panel with a long body', () => {
  it('C1: keeps every block of the scrolling column at its own height, so the body cannot cover Salvar', async () => {
    const dialog = await openPanel()
    const column = dialog.querySelector<HTMLElement>(':scope > div:not([role="separator"])')!

    expect(column.classList.contains('overflow-y-auto')).toBe(true)
    expect(column.classList.contains('[&>*]:shrink-0')).toBe(true)
  })

  it('C2: keeps the short body at its minimum height', async () => {
    const dialog = await openPanel()

    expect(dialog.querySelector('[data-testid="task-body"]')!.classList.contains('min-h-40')).toBe(true)
  })
})
