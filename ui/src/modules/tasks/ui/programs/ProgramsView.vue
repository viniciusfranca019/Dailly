<script setup lang="ts">
import type { TimeZone } from '@dailly/periods'
import {
  FOCUS_LEVELS,
  InvalidWindowError,
  NameRequiredError,
  isFocusLevel,
  isProgramStatus,
  parseNewProgram,
} from '@dailly/tasks-core'
import { LabelFilter, LabelPicker } from '@capabilities/labels'
import type { FocusLevel, ImagesPort, Label, ProgramStatus, ProgramWithTasks, ProgramsPort } from '@shared'
import { computed, onMounted, ref } from 'vue'
import TaskComments, { type CommentsAccess } from '../detail/TaskComments.vue'
import { shownWindow } from './window.js'

/**
 * The Programas view (LAB-9): every program with its tasks, the form of a new
 * one, the program's focus level and a field to bring a task in by its key.
 * The new program is checked here with the core's own parse (C2), so the form
 * refuses before any call and keeps what was typed.
 *
 * Each program's own comments (programa-comentarios) open under its card, in
 * the same list and editor as a task's: only the access changes.
 *
 * The done and canceled programs (programa-estado) sit at the end, in a group
 * that starts collapsed, so the list shows what is being worked on.
 *
 * The global labels go on each card (programa-labels), and the ones some
 * program carries are the filter above: OR between them, cutting both groups.
 */
const props = defineProps<{
  programs: ProgramsPort
  zone: TimeZone
  images: ImagesPort
  /** The global labels (RN13). */
  labels: readonly Label[]
  /** The id of the label with that name, the existing one or a new one; `null` for an empty name. */
  chooseLabel: (name: string) => Promise<string | null>
}>()
/** The labels toggled on in the filter, kept by the screen so they outlive a visit to the board. */
const filterLabels = defineModel<readonly string[]>('filterLabels', { required: true })
const emit = defineEmits<{
  open: [task: { key: string; boardId: string }]
  /** A label write was refused: the labels on the screen may be old (one deleted elsewhere). */
  labelsRefused: []
}>()

const list = ref<readonly ProgramWithTasks[]>([])
const failed = ref<string | null>(null)
/** Until the first read answers: the empty state would say something false. */
const loading = ref(true)
const creating = ref(false)
const draft = ref({ name: '', objective: '', windowStart: '', windowEnd: '', exitWhen: '' })
const formError = ref<string | null>(null)
const keys = ref<Record<string, string>>({})
const refusals = ref<Record<string, string>>({})

/** The filter's own chip for the programs with no label (programa-sem-label); no label has this id, a UUID. */
const NO_LABEL: Label = { id: 'no-label', name: 'sem label', color: 'gray' }
const passes = (program: ProgramWithTasks, id: string) =>
  id === NO_LABEL.id ? program.labelIds.length === 0 : program.labelIds.includes(id)
/**
 * Only the labels some program carries: the rest are of tasks and day logs, and
 * would filter to nothing. "sem label" needs a labeled program too, or it would cut nothing.
 */
const isOffered = (id: string) =>
  list.value.some((program) => passes(program, id)) &&
  (id !== NO_LABEL.id || list.value.some((program) => program.labelIds.length > 0))
const filterOptions = computed(() => [...props.labels, NO_LABEL].filter((label) => isOffered(label.id)))
/** Only what has a chip cuts: with the labels unread, nothing on the screen could turn it off. */
const filterOn = computed(() => filterLabels.value.filter((id) => filterOptions.value.some((label) => label.id === id)))
const shown = computed(() =>
  filterOn.value.length === 0
    ? list.value
    : list.value.filter((program) => filterOn.value.some((id) => passes(program, id))),
)
function toggleFilter(id: string): void {
  filterLabels.value = filterOn.value.includes(id) ? filterOn.value.filter((on) => on !== id) : [...filterOn.value, id]
}

/** The active programs first, then the closed ones, each in the order of creation. */
const active = computed(() => shown.value.filter((program) => program.status === 'active'))
const closed = computed(() => shown.value.filter((program) => program.status !== 'active'))
const groups = computed(() => [
  { id: 'active', programs: active.value },
  { id: 'closed', programs: closed.value },
])
const closedOpen = ref(false)

const STATUS_LABELS: Record<ProgramStatus, string> = { active: 'ativo', done: 'concluído', canceled: 'cancelado' }

const reason = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback)

async function load(): Promise<void> {
  try {
    list.value = await props.programs.programs()
    // A label off its last program, or deleted, is turned off for good: back on a program, it comes unpressed.
    filterLabels.value = filterLabels.value.filter(isOffered)
    failed.value = null
  } catch (cause) {
    failed.value = reason(cause, 'não consegui ler os programas')
  }
  loading.value = false
}
onMounted(load)

async function create(): Promise<void> {
  let input
  try {
    input = parseNewProgram(draft.value)
  } catch (cause) {
    if (cause instanceof NameRequiredError || cause instanceof InvalidWindowError) {
      formError.value = cause.message
      return
    }
    throw cause
  }
  try {
    await props.programs.createProgram(input)
  } catch (cause) {
    formError.value = reason(cause, 'não consegui criar o programa')
    return
  }
  creating.value = false
  formError.value = null
  draft.value = { name: '', objective: '', windowStart: '', windowEnd: '', exitWhen: '' }
  // Born with no label: a filter left on would hide what was just created.
  filterLabels.value = []
  await load()
}

/** The programs whose task list is open; every list starts collapsed (programa-tarefas-toggle). */
const tasksOpen = ref<Record<string, boolean>>({})

async function addTask(program: ProgramWithTasks): Promise<void> {
  const key = (keys.value[program.id] ?? '').trim()
  if (key === '') return
  try {
    const updated = await props.programs.addToProgram(program.id, key)
    refusals.value = { ...refusals.value, [program.id]: updated ? '' : 'programa não encontrado' }
    if (updated) {
      keys.value = { ...keys.value, [program.id]: '' }
      // The list opens to show the task that came in, or "Adicionar" looks like it did nothing.
      tasksOpen.value = { ...tasksOpen.value, [program.id]: true }
    }
  } catch (cause) {
    refusals.value = { ...refusals.value, [program.id]: reason(cause, 'não consegui adicionar a tarefa') }
  }
  await load()
}

async function setFocus(program: ProgramWithTasks, value: string): Promise<void> {
  const level: FocusLevel | null = isFocusLevel(value) ? value : null
  try {
    await props.programs.setFocus({ program: program.id }, level)
    refusals.value = { ...refusals.value, [program.id]: '' }
  } catch (cause) {
    refusals.value = { ...refusals.value, [program.id]: reason(cause, 'não consegui mudar o foco') }
  }
  await load()
}

async function setStatus(program: ProgramWithTasks, value: string): Promise<void> {
  if (!isProgramStatus(value)) return
  try {
    const updated = await props.programs.setProgramStatus(program.id, value)
    refusals.value = { ...refusals.value, [program.id]: updated ? '' : 'programa não encontrado' }
  } catch (cause) {
    refusals.value = { ...refusals.value, [program.id]: reason(cause, 'não consegui mudar o estado') }
  }
  await load()
}

/**
 * One label write at a time, each over the labels read just before it: the
 * write replaces the whole set, so two in a row over the same read would lose
 * the first, and a label deleted elsewhere would have the set refused.
 */
let labelWrites: Promise<void> = Promise.resolve()
function changeLabels(programId: string, change: (labelIds: readonly string[]) => Promise<readonly string[]>): void {
  labelWrites = labelWrites.then(async () => {
    try {
      const fresh = (await props.programs.programs()).find((program) => program.id === programId)
      const updated = fresh ? await props.programs.setProgramLabels(programId, await change(fresh.labelIds)) : null
      refusals.value = { ...refusals.value, [programId]: updated ? '' : 'programa não encontrado' }
    } catch (cause) {
      refusals.value = { ...refusals.value, [programId]: reason(cause, 'não consegui mudar as labels') }
      emit('labelsRefused')
    }
    await load()
  })
}
function addLabel(programId: string, name: string): void {
  if (name.trim() === '') return
  changeLabels(programId, async (labelIds) => {
    const id = await props.chooseLabel(name)
    return id === null ? labelIds : [...labelIds, id]
  })
}
function dropLabel(programId: string, id: string): void {
  changeLabels(programId, async (labelIds) => labelIds.filter((chosen) => chosen !== id))
}

/** The programs whose comments are open. */
const commentsOpen = ref<Record<string, boolean>>({})
const accesses = new Map<string, CommentsAccess>()
function commentsOf(programId: string): CommentsAccess {
  let access = accesses.get(programId)
  if (!access) {
    access = {
      list: () => props.programs.programComments(programId),
      add: (body) => props.programs.addProgramComment(programId, body),
      remove: (id) => props.programs.deleteProgramComment(programId, id),
    }
    accesses.set(programId, access)
  }
  return access
}
async function commentsGone(program: ProgramWithTasks): Promise<void> {
  commentsOpen.value = { ...commentsOpen.value, [program.id]: false }
  refusals.value = { ...refusals.value, [program.id]: 'programa não encontrado' }
  await load()
}

const FIELDS = [
  { key: 'name', label: 'Nome', type: 'text' },
  { key: 'objective', label: 'Objetivo', type: 'text' },
  { key: 'windowStart', label: 'Início da janela', type: 'date' },
  { key: 'windowEnd', label: 'Fim da janela', type: 'date' },
  { key: 'exitWhen', label: 'Sai quando', type: 'text' },
] as const
</script>

<template>
  <section aria-label="Programas" class="flex flex-col gap-4">
    <p v-if="loading" class="text-sm text-[#747e8f]">Carregando os programas…</p>
    <p v-if="failed" role="alert" class="text-sm text-red-300">{{ failed }}</p>

    <div>
      <button
        v-if="!creating"
        type="button"
        class="rounded-md border border-[#1e2638] px-2 py-1 text-xs text-gray-200 hover:bg-[#1e2638]"
        @click="creating = true"
      >
        Novo programa
      </button>
      <form
        v-else
        aria-label="Novo programa"
        class="flex max-w-md flex-col gap-2 rounded-lg border border-[#1e2638] p-3"
        @submit.prevent="create"
      >
        <label v-for="field in FIELDS" :key="field.key" class="flex flex-col gap-1 text-xs text-[#747e8f]">
          {{ field.label }}
          <input
            v-model="draft[field.key]"
            :type="field.type"
            :aria-label="field.label"
            class="rounded-md border border-[#1e2638] bg-transparent px-2 py-1 text-sm text-gray-200 outline-none focus:border-[#3b82f6]"
          />
        </label>
        <p v-if="formError" role="alert" class="text-sm text-red-300">{{ formError }}</p>
        <div class="flex gap-2">
          <button type="submit" class="rounded-md bg-[#3b82f6] px-2 py-1 text-xs text-white">Criar</button>
          <button type="button" class="px-2 py-1 text-xs text-[#747e8f]" @click="creating = false; formError = null">
            Cancelar
          </button>
        </div>
      </form>
    </div>

    <div v-if="filterOptions.length > 0" class="flex flex-wrap items-center gap-2 text-xs">
      <LabelFilter :labels="filterOptions" :label-ids="filterOn" @toggle="toggleFilter" />
      <button
        v-if="filterOn.length > 0"
        type="button"
        class="text-[#747e8f] underline hover:text-gray-200"
        @click="filterLabels = []"
      >
        Limpar filtro
      </button>
    </div>

    <p v-if="!loading && list.length === 0 && !failed" class="text-sm text-[#747e8f]">Nenhum programa ainda</p>
    <p v-else-if="list.length > 0 && active.length === 0" class="text-sm text-[#747e8f]">
      {{ filterOn.length > 0 ? 'nenhum programa ativo com esse filtro' : 'Nenhum programa ativo' }}
    </p>

    <template v-for="group in groups" :key="group.id">
      <button
        v-if="group.id === 'closed' && group.programs.length > 0"
        type="button"
        :aria-expanded="closedOpen ? 'true' : 'false'"
        class="self-start text-xs text-[#747e8f] hover:text-gray-200"
        @click="closedOpen = !closedOpen"
      >
        Concluídos e cancelados ({{ group.programs.length }})
      </button>
      <template v-if="group.id === 'active' || closedOpen">
        <article
          v-for="program in group.programs"
          :key="program.id"
          :aria-label="`Programa ${program.name}`"
          class="flex flex-col gap-2 rounded-lg border border-[#1e2638] p-3"
          :class="program.status === 'active' ? '' : 'opacity-70'"
        >
          <header class="flex items-center gap-3">
            <h2 class="text-sm font-medium text-gray-100">{{ program.name }}</h2>
            <span
              v-if="program.status !== 'active'"
              data-program-status
              class="rounded-md border border-[#1e2638] px-1.5 py-0.5 text-[10px] text-[#747e8f]"
            >
              {{ STATUS_LABELS[program.status] }}
            </span>
            <select
              :aria-label="`Estado de ${program.name}`"
              :value="program.status"
              class="ml-auto rounded-md border border-[#1e2638] bg-transparent px-1 py-0.5 text-xs text-gray-200"
              @change="setStatus(program, ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="(label, status) in STATUS_LABELS" :key="status" :value="status" class="bg-[#0b101b]">
                {{ label }}
              </option>
            </select>
            <select
              :aria-label="`Foco de ${program.name}`"
              :value="program.focus ?? ''"
              :disabled="program.status !== 'active'"
              :title="program.status === 'active' ? undefined : 'reabra o programa para pô-lo em foco'"
              class="rounded-md border border-[#1e2638] bg-transparent px-1 py-0.5 text-xs text-gray-200 disabled:opacity-50"
              @change="setFocus(program, ($event.target as HTMLSelectElement).value)"
            >
              <option value="" class="bg-[#0b101b]">fora de foco</option>
              <option v-for="level in FOCUS_LEVELS" :key="level" :value="level" class="bg-[#0b101b]">{{ level }}</option>
            </select>
          </header>
          <LabelPicker
            :labels="labels"
            :chosen="program.labelIds"
            :list-id="`program-labels-${program.id}`"
            @add="addLabel(program.id, $event)"
            @remove="dropLabel(program.id, $event)"
          />
          <p v-if="program.objective" class="text-xs text-gray-300">{{ program.objective }}</p>
          <p v-if="program.windowStart || program.windowEnd" class="text-xs text-[#747e8f]">
            {{ shownWindow(program.windowStart, program.windowEnd) }}
          </p>
          <p v-if="program.exitWhen" class="text-xs text-[#747e8f]">sai quando: {{ program.exitWhen }}</p>

          <p v-if="program.tasks.length === 0" class="text-xs text-[#747e8f]">sem tarefas</p>
          <button
            v-else
            type="button"
            :aria-expanded="tasksOpen[program.id] ? 'true' : 'false'"
            :aria-label="`Tarefas de ${program.name} (${program.tasks.length})`"
            class="self-start text-xs text-[#747e8f] hover:text-gray-200"
            @click="tasksOpen = { ...tasksOpen, [program.id]: !tasksOpen[program.id] }"
          >
            Tarefas ({{ program.tasks.length }})
          </button>
          <ul v-if="program.tasks.length > 0 && tasksOpen[program.id]" class="flex flex-col gap-1 text-sm">
            <li v-for="task in program.tasks" :key="task.key" class="flex items-center gap-2">
              <button type="button" class="font-mono text-xs text-[#3b82f6] hover:underline" @click="emit('open', task)">
                {{ task.key }}
              </button>
              <span class="text-gray-200">{{ task.title }}</span>
              <span class="ml-auto text-xs text-[#747e8f]">{{ task.status }}</span>
            </li>
          </ul>

          <form class="flex items-center gap-2" @submit.prevent="addTask(program)">
            <input
              v-model="keys[program.id]"
              :aria-label="`Tarefa para ${program.name}`"
              placeholder="LAB-5"
              class="w-28 rounded-md border border-[#1e2638] bg-transparent px-2 py-0.5 text-xs text-gray-200 outline-none focus:border-[#3b82f6]"
            />
            <button type="submit" class="text-xs text-[#747e8f] hover:text-gray-200">Adicionar</button>
          </form>
          <p v-if="refusals[program.id]" role="alert" class="text-xs text-red-300">{{ refusals[program.id] }}</p>

          <button
            type="button"
            :aria-label="`Comentários de ${program.name}`"
            :aria-expanded="commentsOpen[program.id] ? 'true' : 'false'"
            class="self-start text-xs text-[#747e8f] hover:text-gray-200"
            @click="commentsOpen = { ...commentsOpen, [program.id]: !commentsOpen[program.id] }"
          >
            Comentários
          </button>
          <TaskComments
            v-if="commentsOpen[program.id]"
            :access="commentsOf(program.id)"
            :zone="zone"
            :images="images"
            @gone="commentsGone(program)"
          />
        </article>
      </template>
    </template>
  </section>
</template>
