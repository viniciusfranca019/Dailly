// @vitest-environment jsdom
import { inMemoryTaskStore } from '@dailly/tasks-core/testing'
import type { Label, LabelsPort, TasksPort } from '@shared'
import { programsOver, testLabelsPort, testSharedDeps } from '@shared/testing.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, type App } from 'vue'
import Tasks from './Tasks.vue'

/** programa-labels, C1 to C4: the labels on a program's card, and the filter of the Programas view. */
const settle = async () => {
  for (let i = 0; i < 12; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

let app: App | undefined
beforeEach(() => localStorage.clear())
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

const LABS: Label = { id: 'labs', name: 'labs', color: 'blue' }
const KON: Label = { id: 'kon', name: 'kon', color: 'green' }
const LOOSE: Label = { id: 'loose', name: 'solta', color: 'red' }

/** The programs wilquer (labs), infra (kon), nelly (none) and kdt (labs, done), as each test tags them. */
async function world(seed: readonly Label[], tags: Record<string, readonly string[]> = {}, closed: readonly string[] = []) {
  const port = testLabelsPort(seed)
  const ids = new Set(seed.map((label) => label.id))
  const labels: LabelsPort = {
    ...port,
    create: async (input) => {
      const created = await port.create(input)
      ids.add(created.id)
      return created
    },
    delete: async (id) => {
      ids.delete(id)
      return port.delete(id)
    },
  }
  let n = 0
  const store = inMemoryTaskStore({ newId: () => `id-${(n += 1)}`, now: () => '2026-12-23T12:00:00.000Z', labels: () => [...ids] })
  for (const name of ['wilquer', 'infra', 'nelly', 'kdt']) {
    const program = await store.createProgram({ name, objective: '', windowStart: null, windowEnd: null, exitWhen: '' })
    await store.setProgramLabels(program.id, tags[name] ?? [])
    if (closed.includes(name)) await store.setProgramStatus(program.id, 'done')
  }
  return { store, labels }
}

async function mount({ store, labels }: Awaited<ReturnType<typeof world>>) {
  const host = document.createElement('div')
  document.body.append(host)
  const tasks = { boards: () => store.boards(), board: (id: string) => store.board(id) } as unknown as TasksPort
  app = createApp(Tasks, { deps: { ...testSharedDeps(), tasks, labels, programs: programsOver(store) } })
  app.mount(host)
  await settle()
  await click(host, 'Programas')
  return host
}

const button = (root: Element, name: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === name || b.getAttribute('aria-label') === name,
  )
async function click(root: Element, name: string) {
  button(root, name)!.click()
  await settle()
}
const card = (host: Element, name: string) => host.querySelector(`[aria-label="Programa ${name}"]`)!
const chips = (host: Element, name: string) =>
  [...card(host, name).querySelectorAll('[data-testid="chosen-label-name"]')].map((chip) => chip.textContent)
const shown = (host: Element) => [...host.querySelectorAll('article h2')].map((title) => title.textContent)
const filter = (host: Element) => host.querySelector('[aria-label="Filtrar por label"]')
const options = (host: Element) => [...(filter(host)?.querySelectorAll('button') ?? [])].map((b) => b.textContent?.trim())
function type(host: Element, program: string, text: string) {
  const input = card(host, program).querySelector<HTMLInputElement>('[aria-label="Adicionar label"]')!
  input.value = text
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
}

describe('C1: Um programa recebe labels', () => {
  it('uma label nova é criada, aparece no card e continua lá ao recarregar', async () => {
    const seeded = await world([])
    let host = await mount(seeded)

    type(host, 'wilquer', 'labs')
    await settle()

    expect(chips(host, 'wilquer')).toEqual(['labs'])
    expect((await seeded.labels.list()).map((label) => label.name)).toEqual(['labs'])
    app!.unmount()
    host = await mount(seeded)
    expect(chips(host, 'wilquer')).toEqual(['labs'])
    expect(chips(host, 'nelly')).toEqual([])
  })

  it('uma label que já existe é reaproveitada, sem diferenciar maiúsculas', async () => {
    const seeded = await world([LABS])
    const host = await mount(seeded)

    type(host, 'wilquer', 'LABS')
    await settle()

    expect(chips(host, 'wilquer')).toEqual(['labs'])
    expect(await seeded.labels.list()).toHaveLength(1)
  })

  it('duas labels digitadas em seguida ficam as duas, e dá para tirar uma', async () => {
    const host = await mount(await world([LABS, KON]))

    type(host, 'wilquer', 'labs')
    type(host, 'wilquer', 'kon')
    await settle()
    expect(chips(host, 'wilquer').sort()).toEqual(['kon', 'labs'])

    await click(card(host, 'wilquer'), 'Tirar labs')
    expect(chips(host, 'wilquer')).toEqual(['kon'])
  })
})

describe('C5: O que o MCP mudou aparece na tela', () => {
  it('uma label criada e posta fora desta tela aparece ao entrar em Programas', async () => {
    const seeded = await world([])
    const host = await mount(seeded)
    await click(host, 'Board')
    const labs = await seeded.labels.create({ name: 'labs', color: 'blue' })
    const wilquer = (await seeded.store.programs())[0]!
    await seeded.store.setProgramLabels(wilquer.id, [labs.id])

    await click(host, 'Programas')

    expect(chips(host, 'wilquer')).toEqual(['labs'])
    expect(options(host)).toEqual(['labs', 'sem label'])
  })
})

describe('C2: O filtro mostra só os programas da label', () => {
  const TAGS = { wilquer: ['labs'], infra: ['kon'], kdt: ['labs'] }

  it('só os ativos da label, e o grupo dos fechados conta e mostra só os dela', async () => {
    const host = await mount(await world([LABS, KON], { ...TAGS, nelly: ['kon'] }, ['kdt', 'nelly']))
    expect(button(host, 'Concluídos e cancelados (2)')).toBeDefined()

    await click(filter(host)!, 'labs')

    expect(shown(host)).toEqual(['wilquer'])
    await click(host, 'Concluídos e cancelados (1)')
    expect(shown(host)).toEqual(['wilquer', 'kdt'])
  })

  it('ligar outra soma, e com nenhuma ligada aparecem todos', async () => {
    const host = await mount(await world([LABS, KON], TAGS))

    await click(filter(host)!, 'labs')
    await click(filter(host)!, 'kon')
    expect(shown(host)).toEqual(['wilquer', 'infra', 'kdt'])

    await click(host, 'Limpar filtro')
    expect(shown(host)).toEqual(['wilquer', 'infra', 'nelly', 'kdt'])
  })

  it('oferece só as labels que algum programa usa, e sem nenhuma não há filtro', async () => {
    const host = await mount(await world([LABS, LOOSE], { wilquer: ['labs'] }))
    expect(options(host)).toEqual(['labs', 'sem label'])

    await click(card(host, 'wilquer'), 'Tirar labs')
    expect(filter(host)).toBeNull()
  })

  it('a label que sai do último programa e volta aparece desligada', async () => {
    const host = await mount(await world([LABS], { wilquer: ['labs'] }))
    await click(filter(host)!, 'labs')
    await click(card(host, 'wilquer'), 'Tirar labs')

    type(host, 'nelly', 'labs')
    await settle()

    expect(shown(host)).toEqual(['wilquer', 'infra', 'nelly', 'kdt'])
    expect(button(filter(host)!, 'labs')?.getAttribute('aria-pressed')).toBe('false')
  })

  it('quando só os fechados têm a label, diz que nenhum ativo passa', async () => {
    const host = await mount(await world([LABS], { kdt: ['labs'] }, ['kdt']))

    await click(filter(host)!, 'labs')

    expect(host.textContent).toContain('nenhum programa ativo com esse filtro')
    expect(button(host, 'Concluídos e cancelados (1)')).toBeDefined()
  })

  it('continua ligado ao ir ao Board e voltar', async () => {
    const host = await mount(await world([LABS, KON], TAGS))
    await click(filter(host)!, 'labs')

    await click(host, 'Board')
    await click(host, 'Programas')

    expect(shown(host)).toEqual(['wilquer', 'kdt'])
  })

  it('criar um programa com o filtro ligado limpa o filtro, para ele aparecer', async () => {
    const host = await mount(await world([LABS, KON], TAGS))
    await click(filter(host)!, 'labs')

    await click(host, 'Novo programa')
    const form = host.querySelector<HTMLFormElement>('form[aria-label="Novo programa"]')!
    const name = form.querySelector<HTMLInputElement>('[aria-label="Nome"]')!
    name.value = 'refin'
    name.dispatchEvent(new Event('input'))
    form.dispatchEvent(new Event('submit', { cancelable: true }))
    await settle()

    expect(shown(host)).toContain('refin')
  })
})

describe('C3: Uma label recusada', () => {
  it('mostra a recusa no card, e o programa fica com as que tinha', async () => {
    const seeded = await world([LABS], { wilquer: ['labs'] })
    const host = await mount({
      ...seeded,
      labels: { ...seeded.labels, create: async () => ({ id: 'nao-existe', name: 'x', color: 'blue' }) },
    })

    type(host, 'wilquer', 'x')
    await settle()

    expect(card(host, 'wilquer').querySelector('[role="alert"]')?.textContent).toBe('contém uma label que não existe')
    expect(chips(host, 'wilquer')).toEqual(['labs'])
  })
})

describe('C4: Uma label apagada sai dos programas', () => {
  it('some do programa e do filtro, e o programa continua', async () => {
    const seeded = await world([LABS, KON], { wilquer: ['labs'], infra: ['kon'] })
    const host = await mount(seeded)
    await click(filter(host)!, 'labs')

    await seeded.labels.delete('labs')
    await click(host, 'Board')
    await click(host, 'Programas')

    expect(options(host)).toEqual(['kon', 'sem label'])
    expect(shown(host)).toEqual(['wilquer', 'infra', 'nelly', 'kdt'])
    expect(chips(host, 'wilquer')).toEqual([])
  })

  it('apagada noutra tela com esta aberta, não atrapalha pôr outra label', async () => {
    const seeded = await world([LABS, KON], { wilquer: ['labs'] })
    const host = await mount(seeded)
    await seeded.labels.delete('labs')

    type(host, 'wilquer', 'kon')
    await settle()

    expect(chips(host, 'wilquer')).toEqual(['kon'])
  })

  it('digitada de novo depois da recusa, é criada outra vez', async () => {
    const seeded = await world([LABS])
    const host = await mount(seeded)
    await seeded.labels.delete('labs')
    type(host, 'wilquer', 'labs')
    await settle()
    expect(chips(host, 'wilquer')).toEqual([])

    type(host, 'wilquer', 'labs')
    await settle()

    expect(chips(host, 'wilquer')).toEqual(['labs'])
    expect(card(host, 'wilquer').querySelector('[role="alert"]')).toBeNull()
  })
})

describe('programa-sem-label: o filtro "sem label"', () => {
  it('C1: mostra só os programas sem nenhuma label, nos ativos e nos fechados', async () => {
    const host = await mount(await world([LABS], { wilquer: ['labs'], infra: ['labs'] }, ['kdt', 'infra']))

    await click(filter(host)!, 'sem label')

    expect(shown(host)).toEqual(['nelly'])
    await click(host, 'Concluídos e cancelados (1)')
    expect(shown(host)).toEqual(['nelly', 'kdt'])
  })

  it('C2: soma com as outras labels', async () => {
    const host = await mount(await world([LABS, KON], { wilquer: ['labs'], infra: ['kon'] }))

    await click(filter(host)!, 'labs')
    await click(filter(host)!, 'sem label')

    expect(shown(host)).toEqual(['wilquer', 'nelly', 'kdt'])
  })

  it('C3: some quando todo programa tem label', async () => {
    const all = { wilquer: ['labs'], infra: ['labs'], nelly: ['labs'], kdt: ['labs'] }
    const host = await mount(await world([LABS], all))

    expect(options(host)).toEqual(['labs'])
  })

  it('C3: quando o último sem label recebe uma, o filtro desliga, e não religa sozinho', async () => {
    const host = await mount(await world([LABS], { wilquer: ['labs'], infra: ['labs'], nelly: ['labs'] }))
    await click(filter(host)!, 'sem label')
    expect(shown(host)).toEqual(['kdt'])

    type(host, 'kdt', 'labs')
    await settle()
    expect(options(host)).toEqual(['labs'])
    expect(shown(host)).toHaveLength(4)

    await click(card(host, 'kdt'), 'Tirar labs')
    expect(shown(host)).toHaveLength(4)
    expect(button(filter(host)!, 'sem label')?.getAttribute('aria-pressed')).toBe('false')
  })
})
