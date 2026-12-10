// @vitest-environment jsdom
import type { TaskStore } from '@dailly/tasks-core'
import { inMemoryTaskStore } from '@dailly/tasks-core/testing'
import type { TasksPort } from '@shared'
import { programsOver, testSharedDeps } from '@shared/testing.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, type App } from 'vue'
import { requestOpen } from '../model/open-request.js'
import Tasks from './Tasks.vue'

/** LAB-9, C1 to C7: the Programas and Foco views, and the program in the task panel. */
const settle = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

let app: App | undefined
beforeEach(() => localStorage.clear())
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

const tasksOver = (store: TaskStore): TasksPort => ({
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
})

/** Boards Labs (LAB-1..8) and VDT (VDT-1..2). */
async function world() {
  let n = 0
  const store = inMemoryTaskStore({ newId: () => `id-${(n += 1)}`, now: () => '2026-11-25T12:00:00.000Z' })
  for (const [name, prefix, count] of [['Labs', 'LAB', 8], ['VDT', 'VDT', 2]] as const) {
    const board = await store.createBoard({ name, prefix })
    const statusId = (await store.board(board.id))!.statuses[1]!.id
    for (let k = 1; k <= count; k += 1) await store.create({ boardId: board.id, title: `${prefix} ${k}`, statusId })
  }
  return store
}

async function mount(store: TaskStore) {
  const host = document.createElement('div')
  document.body.append(host)
  app = createApp(Tasks, { deps: { ...testSharedDeps(), tasks: tasksOver(store), programs: programsOver(store) } })
  app.mount(host)
  await settle()
  return host
}

const button = (root: Element, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  )!
const labeled = <T extends HTMLElement>(root: Element, label: string) => root.querySelector<T>(`[aria-label="${label}"]`)!
function set(element: HTMLInputElement | HTMLSelectElement, value: string) {
  element.value = value
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input'))
}
async function submit(form: HTMLFormElement) {
  form.dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
}
async function show(host: HTMLElement, view: 'Programas' | 'Foco') {
  button(labeled(host, 'Visualização'), view).click()
  await settle()
}
const programCard = (host: HTMLElement, name: string) => labeled(host, `Programa ${name}`)
const level = (host: HTMLElement, name: 'P0' | 'P1' | 'P2') =>
  [...labeled(host, `Foco ${name}`).querySelectorAll('li')].map((li) => li.querySelector('[data-focus-item]')?.textContent?.trim())

async function createProgram(host: HTMLElement, fields: Record<string, string>) {
  button(host, 'Novo programa').click()
  await settle()
  const form = labeled<HTMLFormElement>(host, 'Novo programa')
  for (const [label, value] of Object.entries(fields)) set(labeled<HTMLInputElement>(form, label), value)
  await submit(form)
  return form
}
/** The task list of a program starts collapsed (programa-tarefas-toggle): open it to reach a task. */
async function openTasks(host: HTMLElement, program: string) {
  const toggle = [...programCard(host, program).querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.trim().startsWith('Tarefas ('),
  )!
  if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click()
  await settle()
}
async function addTask(host: HTMLElement, program: string, key: string) {
  const card = programCard(host, program)
  set(labeled<HTMLInputElement>(card, `Tarefa para ${program}`), key)
  await submit(card.querySelector('form')!)
}

const DAILLY = {
  Nome: 'Dailly v1',
  Objetivo: 'fechar a v1',
  'Início da janela': '2026-11-25',
  'Fim da janela': '2026-12-19',
  'Sai quando': 'os cards dailly v1 em Done',
}

describe('C1: Criar um programa', () => {
  it('"Dailly v1" aparece na visão Programas, com objetivo, janela e "sai quando", e sem tarefas', async () => {
    const host = await mount(await world())
    await show(host, 'Programas')

    await createProgram(host, DAILLY)

    const card = programCard(host, 'Dailly v1')
    expect(card.textContent).toContain('fechar a v1')
    expect(card.textContent).toContain('25/11/2026 a 19/12/2026')
    expect(card.textContent).toContain('os cards dailly v1 em Done')
    expect(card.textContent).toContain('sem tarefas')
  })
})

describe('C2: Janela invertida é recusada', () => {
  it('diz "o fim da janela vem depois do início", e o formulário guarda o que foi digitado', async () => {
    const store = await world()
    const host = await mount(store)
    await show(host, 'Programas')

    const form = await createProgram(host, { ...DAILLY, 'Início da janela': '2026-12-19', 'Fim da janela': '2026-11-25' })

    expect(form.querySelector('[role="alert"]')?.textContent?.trim()).toBe('o fim da janela vem depois do início')
    expect(labeled<HTMLInputElement>(form, 'Nome').value).toBe('Dailly v1')
    expect(labeled<HTMLInputElement>(form, 'Fim da janela').value).toBe('2026-11-25')
    expect(await store.programs()).toEqual([])
  })
})

describe('C3: Tarefas de boards diferentes entram num programa', () => {
  it('o programa lista LAB-5 e VDT-2 com chave, título e status, e o painel de cada uma mostra "Dailly v1"', async () => {
    const store = await world()
    const host = await mount(store)
    await show(host, 'Programas')
    await createProgram(host, DAILLY)

    await addTask(host, 'Dailly v1', 'LAB-5')
    await addTask(host, 'Dailly v1', 'vdt-2')

    const rows = [...programCard(host, 'Dailly v1').querySelectorAll('li')].map((li) =>
      [...li.children].map((cell) => cell.textContent?.trim()).join(' '),
    )
    const todo = (await store.board((await store.boards())[1]!.id))!.statuses[1]!.name
    expect(rows).toEqual([`LAB-5 LAB 5 ${todo}`, `VDT-2 VDT 2 ${todo}`])

    await openTasks(host, 'Dailly v1')
    button(programCard(host, 'Dailly v1'), 'LAB-5').click()
    await settle()
    expect(labeled(host, 'Programa da tarefa').textContent?.trim()).toBe('Dailly v1')
    expect(labeled<HTMLInputElement>(host, 'Título').value).toBe('LAB 5')

    await show(host, 'Programas')
    await openTasks(host, 'Dailly v1')
    button(programCard(host, 'Dailly v1'), 'VDT-2').click()
    await settle()
    expect(labeled<HTMLSelectElement>(host, 'Board').selectedOptions[0]?.textContent).toBe('VDT')
    expect(labeled<HTMLInputElement>(host, 'Título').value).toBe('VDT 2')
    expect(labeled(host, 'Programa da tarefa').textContent?.trim()).toBe('Dailly v1')
  })

  it('a task of a board created after the screen opened still opens on its own board', async () => {
    let n = 0
    const store = inMemoryTaskStore({ newId: () => `id-${(n += 1)}`, now: () => '2026-11-25T12:00:00.000Z' })
    const labs = await store.createBoard({ name: 'Labs', prefix: 'LAB' })
    for (let k = 1; k <= 2; k += 1) await store.create({ boardId: labs.id, title: `LAB ${k}`, statusId: (await store.board(labs.id))!.statuses[1]!.id })
    const host = await mount(store)
    // Another client makes the board VDT and puts VDT-2 in a program.
    const vdt = await store.createBoard({ name: 'VDT', prefix: 'VDT' })
    for (let k = 1; k <= 2; k += 1) await store.create({ boardId: vdt.id, title: `VDT ${k}`, statusId: (await store.board(vdt.id))!.statuses[1]!.id })
    const program = await store.createProgram({ name: 'Dailly v1', objective: '', windowStart: null, windowEnd: null, exitWhen: '' })
    await store.addToProgram(program.id, { prefix: 'VDT', key: 2 })
    await show(host, 'Programas')

    await openTasks(host, 'Dailly v1')
    button(programCard(host, 'Dailly v1'), 'VDT-2').click()
    await settle()

    expect(labeled<HTMLInputElement>(host, 'Título').value).toBe('VDT 2')
  })
})

describe('the views say they are reading', () => {
  it('Programas and Foco show "Carregando…" until the first read answers, never the empty state', async () => {
    const store = await world()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => (release = resolve))
    const programs = programsOver(store)
    const slow = { ...programs, programs: async () => (await gate, programs.programs()), focus: async () => (await gate, programs.focus()) }
    const host = document.createElement('div')
    document.body.append(host)
    app = createApp(Tasks, { deps: { ...testSharedDeps(), tasks: tasksOver(store), programs: slow } })
    app.mount(host)
    await settle()

    await show(host, 'Programas')
    expect(host.textContent).toContain('Carregando os programas…')
    expect(host.textContent).not.toContain('Nenhum programa ainda')
    await show(host, 'Foco')
    expect(host.textContent).toContain('Carregando o foco…')
    expect(host.textContent).not.toContain('nada aqui')

    release()
    await settle()
    expect(host.textContent).toContain('nada aqui')
  })
})

describe('C4: Uma tarefa fica em um programa só', () => {
  it('diz "LAB-5 já está no programa Dailly v1", e LAB-5 continua só no "Dailly v1"', async () => {
    const store = await world()
    const host = await mount(store)
    await show(host, 'Programas')
    await createProgram(host, DAILLY)
    await createProgram(host, { Nome: 'Outro' })
    await addTask(host, 'Dailly v1', 'LAB-5')

    await addTask(host, 'Outro', 'LAB-5')

    expect(programCard(host, 'Outro').querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'LAB-5 já está no programa Dailly v1',
    )
    expect(programCard(host, 'Outro').textContent).toContain('sem tarefas')
    expect((await store.programs())[0]?.tasks.map((task) => task.key)).toEqual(['LAB-5'])

    // A later action that works clears the refusal under the card.
    await addTask(host, 'Outro', 'LAB-6')
    expect(programCard(host, 'Outro').querySelector('[role="alert"]')).toBeNull()
  })
})

describe('C5: Programa e tarefa avulsa entram em foco', () => {
  it('a visão Foco mostra "Dailly v1" em P0 e LAB-8 em P1, e LAB-5 mostra "foco P0 · Dailly v1"', async () => {
    const store = await world()
    const host = await mount(store)
    await show(host, 'Programas')
    await createProgram(host, DAILLY)
    await addTask(host, 'Dailly v1', 'LAB-5')

    set(labeled<HTMLSelectElement>(programCard(host, 'Dailly v1'), 'Foco de Dailly v1'), 'P0')
    await settle()
    await show(host, 'Foco')
    const form = labeled<HTMLFormElement>(host, 'Pôr tarefa em foco')
    set(labeled<HTMLInputElement>(form, 'Chave da tarefa'), 'LAB-8')
    set(labeled<HTMLSelectElement>(form, 'Nível'), 'P1')
    await submit(form)

    expect(level(host, 'P0')).toEqual(['Dailly v1'])
    expect(level(host, 'P1')).toEqual(['LAB-8 LAB 8'])
    await show(host, 'Programas')
    await openTasks(host, 'Dailly v1')
    button(programCard(host, 'Dailly v1'), 'LAB-5').click()
    await settle()
    expect(labeled(host, 'Programa da tarefa').textContent?.trim()).toBe('foco P0 · Dailly v1')
  })
})

describe('C6: Tarefa de programa não entra no foco sozinha', () => {
  it('diz "LAB-5 é do programa Dailly v1: ponha o programa em foco"', async () => {
    const store = await world()
    const host = await mount(store)
    await show(host, 'Programas')
    await createProgram(host, DAILLY)
    await addTask(host, 'Dailly v1', 'LAB-5')
    await show(host, 'Foco')

    const form = labeled<HTMLFormElement>(host, 'Pôr tarefa em foco')
    set(labeled<HTMLInputElement>(form, 'Chave da tarefa'), 'LAB-5')
    set(labeled<HTMLSelectElement>(form, 'Nível'), 'P0')
    await submit(form)

    expect(form.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'LAB-5 é do programa Dailly v1: ponha o programa em foco',
    )
    expect(level(host, 'P0')).toEqual([])
  })
})

describe('C7: Tirar do foco', () => {
  it('"Dailly v1" some da visão Foco e continua na visão Programas, com as tarefas', async () => {
    const store = await world()
    const host = await mount(store)
    await show(host, 'Programas')
    await createProgram(host, DAILLY)
    await addTask(host, 'Dailly v1', 'LAB-5')
    set(labeled<HTMLSelectElement>(programCard(host, 'Dailly v1'), 'Foco de Dailly v1'), 'P0')
    await settle()
    await show(host, 'Foco')

    button(labeled(host, 'Foco P0'), 'Tirar Dailly v1 do foco').click()
    await settle()

    expect(level(host, 'P0')).toEqual([])
    await show(host, 'Programas')
    await openTasks(host, 'Dailly v1')
    expect(programCard(host, 'Dailly v1').textContent).toContain('LAB-5')
    expect(labeled<HTMLSelectElement>(programCard(host, 'Dailly v1'), 'Foco de Dailly v1').value).toBe('')
  })
})

describe('gate LAB-9 PR 2, iteration 2', () => {
  it('the task panel closes when the screen goes to Programas or Foco, so its program line is never stale', async () => {
    const store = await world()
    const host = await mount(store)
    set(labeled<HTMLSelectElement>(host, 'Board'), (await store.boards())[1]!.id)
    await settle()
    ;[...host.querySelectorAll<HTMLElement>('section li')].find((li) => li.textContent?.includes('LAB-5'))!.click()
    await settle()
    expect(host.querySelector('[role="dialog"]')).not.toBeNull()

    await show(host, 'Programas')

    expect(host.querySelector('[role="dialog"]')).toBeNull()
  })

  it('a failed "Tirar do foco" says why, and Foco claims no empty level when its read failed', async () => {
    const store = await world()
    const program = await store.createProgram({ name: 'Dailly v1', objective: '', windowStart: null, windowEnd: null, exitWhen: '' })
    await store.setFocus({ program: program.id }, 'P0')
    const real = programsOver(store)
    const refusing = { ...real, setFocus: async () => Promise.reject(new Error('não consegui tirar do foco')) }
    const host = document.createElement('div')
    document.body.append(host)
    app = createApp(Tasks, { deps: { ...testSharedDeps(), tasks: tasksOver(store), programs: refusing } })
    app.mount(host)
    await settle()
    await show(host, 'Foco')

    button(labeled(host, 'Foco P0'), 'Tirar Dailly v1 do foco').click()
    await settle()
    expect(host.querySelector('[role="alert"]')?.textContent?.trim()).toBe('não consegui tirar do foco')

    app.unmount()
    host.remove()
    const broken = { ...real, focus: async () => Promise.reject(new Error('não consegui ler o foco')) }
    const again = document.createElement('div')
    document.body.append(again)
    app = createApp(Tasks, { deps: { ...testSharedDeps(), tasks: tasksOver(store), programs: broken } })
    app.mount(again)
    await settle()
    await show(again, 'Foco')
    expect(again.querySelector('[role="alert"]')?.textContent?.trim()).toBe('não consegui ler o foco')
    expect(again.textContent).not.toContain('nada aqui')
  })
})

describe('gate LAB-9 PR 2, iteration 3', () => {
  it("the search's open request shows the task in the board view, never over Programas", async () => {
    const store = await world()
    const labs = (await store.boards())[1]!
    localStorage.setItem('dailly.tasks.view', 'programs')
    const host = await mount(store)

    requestOpen({ boardId: labs.id, prefix: 'LAB', key: 5 })
    await settle()

    expect(labeled(host, 'Visualização').querySelector('[aria-pressed="true"]')?.textContent?.trim()).toBe('Board')
    expect(labeled<HTMLInputElement>(host, 'Título').value).toBe('LAB 5')
    expect(host.querySelector('[aria-label="Programas"]')).toBeNull()
  })
})

describe('programa-estado: os fechados no fim, num grupo recolhido', () => {
  /** "Dailly v1" active, "Infra" done and "Konsuelo" canceled. */
  async function withClosed() {
    const store = await world()
    const NEW = { objective: '', windowStart: null, windowEnd: null, exitWhen: '' }
    await store.createProgram({ name: 'Dailly v1', ...NEW })
    const infra = await store.createProgram({ name: 'Infra', ...NEW })
    const konsuelo = await store.createProgram({ name: 'Konsuelo', ...NEW })
    await store.setProgramStatus(infra.id, 'done')
    await store.setProgramStatus(konsuelo.id, 'canceled')
    return store
  }
  const toggle = (host: HTMLElement) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('Concluídos e cancelados'))
  const shownPrograms = (host: HTMLElement) =>
    [...host.querySelectorAll('article[aria-label^="Programa "]')].map((card) => card.getAttribute('aria-label'))

  it('C6: os ativos aparecem como hoje, e os fechados ficam num grupo recolhido "Concluídos e cancelados (2)"', async () => {
    const host = await mount(await withClosed())
    await show(host, 'Programas')

    expect(shownPrograms(host)).toEqual(['Programa Dailly v1'])
    expect(toggle(host)?.textContent?.trim()).toBe('Concluídos e cancelados (2)')
    expect(toggle(host)?.getAttribute('aria-expanded')).toBe('false')
  })

  it('C7: o toggle abre o grupo, com o selo de cada um, e outro clique fecha', async () => {
    const host = await mount(await withClosed())
    await show(host, 'Programas')

    toggle(host)!.click()
    await settle()
    expect(toggle(host)?.getAttribute('aria-expanded')).toBe('true')
    expect(shownPrograms(host)).toEqual(['Programa Dailly v1', 'Programa Infra', 'Programa Konsuelo'])
    expect(programCard(host, 'Infra').querySelector('[data-program-status]')?.textContent?.trim()).toBe('concluído')
    expect(programCard(host, 'Konsuelo').querySelector('[data-program-status]')?.textContent?.trim()).toBe('cancelado')
    expect(programCard(host, 'Dailly v1').querySelector('[data-program-status]')).toBeNull()

    toggle(host)!.click()
    await settle()
    expect(shownPrograms(host)).toEqual(['Programa Dailly v1'])
  })

  it('C8: concluir no select leva o programa para o grupo do fim, e reabrir o traz de volta', async () => {
    const host = await mount(await withClosed())
    await show(host, 'Programas')

    set(labeled<HTMLSelectElement>(programCard(host, 'Dailly v1'), 'Estado de Dailly v1'), 'done')
    await settle()
    expect(shownPrograms(host)).toEqual([])
    expect(host.textContent).toContain('Nenhum programa ativo')
    expect(host.textContent).not.toContain('Nenhum programa ainda')
    expect(toggle(host)?.textContent?.trim()).toBe('Concluídos e cancelados (3)')

    toggle(host)!.click()
    await settle()
    set(labeled<HTMLSelectElement>(programCard(host, 'Infra'), 'Estado de Infra'), 'active')
    await settle()
    expect(shownPrograms(host).slice(0, 1)).toEqual(['Programa Infra'])
    expect(toggle(host)?.textContent?.trim()).toBe('Concluídos e cancelados (2)')
  })

  it('C8: sem programa fechado, o toggle não aparece', async () => {
    const store = await world()
    await store.createProgram({ name: 'Dailly v1', objective: '', windowStart: null, windowEnd: null, exitWhen: '' })
    const host = await mount(store)
    await show(host, 'Programas')

    expect(shownPrograms(host)).toEqual(['Programa Dailly v1'])
    expect(toggle(host)).toBeUndefined()
  })

  it('o programa fechado não oferece foco, e a recusa de mudar o estado aparece no card', async () => {
    const store = await withClosed()
    const real = programsOver(store)
    const host = document.createElement('div')
    document.body.append(host)
    const refusing = { ...real, setProgramStatus: async () => Promise.reject(new Error('não consegui mudar o estado')) }
    app = createApp(Tasks, { deps: { ...testSharedDeps(), tasks: tasksOver(store), programs: refusing } })
    app.mount(host)
    await settle()
    await show(host, 'Programas')

    toggle(host)!.click()
    await settle()
    expect(labeled<HTMLSelectElement>(programCard(host, 'Infra'), 'Foco de Infra').disabled).toBe(true)
    expect(labeled<HTMLSelectElement>(programCard(host, 'Dailly v1'), 'Foco de Dailly v1').disabled).toBe(false)

    set(labeled<HTMLSelectElement>(programCard(host, 'Dailly v1'), 'Estado de Dailly v1'), 'done')
    await settle()
    expect(programCard(host, 'Dailly v1').querySelector('[role="alert"]')?.textContent?.trim()).toBe('não consegui mudar o estado')
  })
})

describe('programa-tarefas-toggle: a lista de tarefas do programa abre recolhida', () => {
  /** "Dailly v1" with LAB-5 and VDT-2, and "Vazio" with none, made in the store. */
  async function withTasks() {
    const store = await world()
    const NEW = { objective: '', windowStart: null, windowEnd: null, exitWhen: '' }
    const dailly = await store.createProgram({ name: 'Dailly v1', ...NEW })
    await store.createProgram({ name: 'Vazio', ...NEW })
    await store.addToProgram(dailly.id, { prefix: 'LAB', key: 5 })
    await store.addToProgram(dailly.id, { prefix: 'VDT', key: 2 })
    return store
  }
  const tasksToggle = (card: Element) =>
    [...card.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim().startsWith('Tarefas ('))
  const listedKeys = (card: Element) => [...card.querySelectorAll('li button')].map((b) => b.textContent?.trim())

  it('C1: o card mostra "Tarefas (2)" recolhido, sem a lista', async () => {
    const host = await mount(await withTasks())
    await show(host, 'Programas')

    const card = programCard(host, 'Dailly v1')
    expect(tasksToggle(card)?.textContent?.trim()).toBe('Tarefas (2)')
    expect(tasksToggle(card)?.getAttribute('aria-expanded')).toBe('false')
    expect(listedKeys(card)).toEqual([])
  })

  it('C2: o clique abre a lista com chave, título e status, outro recolhe, e cada programa abre sozinho', async () => {
    const store = await withTasks()
    const other = await store.createProgram({ name: 'Outro', objective: '', windowStart: null, windowEnd: null, exitWhen: '' })
    await store.addToProgram(other.id, { prefix: 'LAB', key: 1 })
    const host = await mount(store)
    await show(host, 'Programas')

    tasksToggle(programCard(host, 'Dailly v1'))!.click()
    await settle()
    const card = programCard(host, 'Dailly v1')
    expect(tasksToggle(card)?.getAttribute('aria-expanded')).toBe('true')
    expect(listedKeys(card)).toEqual(['LAB-5', 'VDT-2'])
    expect(card.textContent).toContain('LAB 5')
    const todo = (await store.board((await store.boards())[1]!.id))!.statuses[1]!.name
    expect(card.querySelector('li')?.textContent).toContain(todo)
    expect(tasksToggle(card)?.getAttribute('aria-label')).toBe('Tarefas de Dailly v1 (2)')
    expect(listedKeys(programCard(host, 'Outro'))).toEqual([])

    tasksToggle(card)!.click()
    await settle()
    expect(listedKeys(programCard(host, 'Dailly v1'))).toEqual([])
  })

  it('C3: programa sem tarefas diz "sem tarefas", sem botão', async () => {
    const host = await mount(await withTasks())
    await show(host, 'Programas')

    const card = programCard(host, 'Vazio')
    expect(card.textContent).toContain('sem tarefas')
    expect(tasksToggle(card)).toBeUndefined()
  })

  it('C4: adicionar uma tarefa num programa recolhido abre a lista, com ela', async () => {
    const host = await mount(await withTasks())
    await show(host, 'Programas')

    await addTask(host, 'Dailly v1', 'LAB-1')

    const card = programCard(host, 'Dailly v1')
    expect(tasksToggle(card)?.textContent?.trim()).toBe('Tarefas (3)')
    expect(tasksToggle(card)?.getAttribute('aria-expanded')).toBe('true')
    expect(listedKeys(card)).toEqual(['LAB-5', 'VDT-2', 'LAB-1'])
  })
})
