import {
  InvalidCategoryError,
  InvalidColorError,
  InvalidMoveToError,
  LastStatusError,
  StatusHasTasksError,
  StatusNameTakenError,
  type StatusPatch,
  BoardNotFoundError,
  CommentRequiredError,
  InvalidPrefixError,
  NameRequiredError,
  PrefixTakenError,
  InvalidLabelError,
  InvalidPriorityError,
  InvalidRankError,
  StatusNotFoundError,
  TitleRequiredError,
  parseKey,
  InvalidWindowError,
  ClosedProgramFocusError,
  TaskInOtherProgramError,
  TaskInProgramFocusError,
  TaskNotFoundError,
  isFocusLevel,
  isProgramStatus,
  parseNewProgram,
  type FocusTarget,
  type BoardPatch,
  type Priority,
  type TaskPatch,
  type TaskStore,
} from '@dailly/tasks-core'
import type { FastifyInstance } from 'fastify'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** `labelIds` on the wire: a list of text ids, on the create and on the patch. */
const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string')

/** The store's refusals, each naming the field the person can fix. */
const REFUSALS: readonly (readonly [new (...args: never[]) => Error, string])[] = [
  [TitleRequiredError, 'title'],
  [InvalidPriorityError, 'priority'],
  [StatusNotFoundError, 'statusId'],
  [InvalidRankError, 'rank'],
  [InvalidLabelError, 'labelIds'],
]

const PATCHABLE: readonly string[] = ['title', 'priority', 'body', 'statusId', 'rank', 'labelIds']

interface Invalid {
  readonly field: string
  readonly message: string
}

const BOARD_PATCHABLE: readonly string[] = ['name', 'prefix']

/** The shape of a board's PATCH; as with tasks, an unknown field is refused, not ignored. */
function parseBoardPatch(body: unknown): { patch: BoardPatch } | { errors: Invalid[] } {
  if (!isRecord(body)) return { errors: [{ field: '', message: 'o corpo deve ser um objeto JSON' }] }
  const errors: Invalid[] = []
  const keys = Object.keys(body)
  for (const key of keys.filter((name) => !BOARD_PATCHABLE.includes(name))) {
    errors.push({ field: key, message: 'não é um campo que se edita' })
  }
  if (keys.length === 0) errors.push({ field: '', message: 'nenhum campo para salvar' })
  const { name, prefix } = body
  if (name !== undefined && typeof name !== 'string') errors.push({ field: 'name', message: 'deve ser texto' })
  if (prefix !== undefined && typeof prefix !== 'string') errors.push({ field: 'prefix', message: 'deve ser texto' })
  if (errors.length > 0) return { errors }
  return {
    patch: {
      ...(name !== undefined ? { name: name as string } : {}),
      ...(prefix !== undefined ? { prefix: prefix as string } : {}),
    },
  }
}

/** The board refusals: the shape ones name a field (400), a prefix in use is a conflict (409). */
function refuseBoard(error: unknown): { code: number; body: unknown } | null {
  if (error instanceof NameRequiredError) return { code: 400, body: { errors: [{ field: 'name', message: error.message }] } }
  if (error instanceof InvalidPrefixError) {
    return { code: 400, body: { errors: [{ field: 'prefix', message: error.message }] } }
  }
  if (error instanceof PrefixTakenError) return { code: 409, body: { error: error.message } }
  return null
}

const TASK_NOT_FOUND = { error: 'tarefa não encontrada' }
const PROGRAM_NOT_FOUND = { error: 'programa não encontrado' }
const COMMENT_NOT_FOUND = { error: 'comentário não encontrado' }

/** A comment's POST body: `body`, text, and nothing else (card #45's Latitude). */
function parseComment(body: unknown): { text: string } | { errors: Invalid[] } {
  if (!isRecord(body)) return { errors: [{ field: '', message: 'o corpo deve ser um objeto JSON' }] }
  const errors: Invalid[] = Object.keys(body)
    .filter((name) => name !== 'body')
    .map((field) => ({ field, message: 'não é um campo do comentário' }))
  if (typeof body.body !== 'string') errors.push({ field: 'body', message: 'deve ser texto' })
  return errors.length > 0 ? { errors } : { text: body.body as string }
}

/** Only the named fields, each text; the values are the store's to judge. */
function onlyText(
  body: unknown,
  allowed: readonly string[],
  required: readonly string[],
): { values: Record<string, string> } | { errors: Invalid[] } {
  if (!isRecord(body)) return { errors: [{ field: '', message: 'o corpo deve ser um objeto JSON' }] }
  const keys = Object.keys(body)
  const errors: Invalid[] = keys
    .filter((name) => !allowed.includes(name))
    .map((field) => ({ field, message: 'não é um campo que se edita' }))
  if (keys.length === 0) errors.push({ field: '', message: 'nenhum campo para salvar' })
  for (const field of allowed) {
    const value = body[field]
    if (value === undefined ? required.includes(field) : typeof value !== 'string') {
      errors.push({ field, message: 'deve ser texto' })
    }
  }
  if (errors.length > 0) return { errors }
  return { values: Object.fromEntries(keys.map((key) => [key, body[key] as string])) }
}

/** The status refusals (card #43): the shape ones name a field (400), the conflicts are 409. */
function refuseStatus(error: unknown): { code: number; body: unknown } | null {
  const field = (name: string, message: string) => ({ code: 400, body: { errors: [{ field: name, message }] } })
  if (error instanceof NameRequiredError) return field('name', error.message)
  if (error instanceof InvalidCategoryError) return field('category', error.message)
  if (error instanceof InvalidColorError) return field('color', error.message)
  if (error instanceof InvalidMoveToError) return field('moveTo', error.message)
  if (error instanceof StatusNameTakenError || error instanceof StatusHasTasksError || error instanceof LastStatusError) {
    return { code: 409, body: { error: error.message } }
  }
  return null
}

const STATUS_NOT_FOUND = { error: 'status não encontrado' }

const BOARD_REQUIRED = { errors: [{ field: 'boardId', message: 'o board é obrigatório' }] }
const BOARD_NOT_FOUND = { error: 'board não encontrado' }

/** The shape of a PATCH body; the values themselves are the store's to judge. */
function parsePatch(body: unknown): { patch: TaskPatch } | { errors: Invalid[] } {
  if (!isRecord(body)) return { errors: [{ field: '', message: 'o corpo deve ser um objeto JSON' }] }
  const errors: Invalid[] = []
  const keys = Object.keys(body)
  // Anything the panel or the board does not send is refused, not ignored
  // (the card's Latitude): a silent 200 would also move the Entry's updated_at.
  for (const key of keys.filter((name) => !PATCHABLE.includes(name))) {
    errors.push({ field: key, message: 'não é um campo que se edita' })
  }
  if (keys.length === 0) errors.push({ field: '', message: 'nenhum campo para salvar' })
  const { title, priority, body: text, statusId, rank, labelIds } = body
  if (title !== undefined && typeof title !== 'string') errors.push({ field: 'title', message: 'deve ser texto' })
  if (priority !== undefined && typeof priority !== 'number') {
    errors.push({ field: 'priority', message: 'deve ser um número de 0 a 4' })
  }
  if (text !== undefined && typeof text !== 'string') errors.push({ field: 'body', message: 'deve ser texto' })
  if ((statusId === undefined) !== (rank === undefined) || (statusId !== undefined && (typeof statusId !== 'string' || typeof rank !== 'string'))) {
    errors.push({ field: 'statusId', message: 'statusId e rank vão juntos, os dois texto' })
  }
  if (labelIds !== undefined && !isIdList(labelIds)) {
    errors.push({ field: 'labelIds', message: 'deve ser uma lista de ids' })
  }
  if (errors.length > 0) return { errors }
  return {
    patch: {
      ...(labelIds !== undefined ? { labelIds: labelIds as string[] } : {}),
      ...(title !== undefined ? { title: title as string } : {}),
      ...(priority !== undefined ? { priority: priority as Priority } : {}),
      ...(text !== undefined ? { body: text as string } : {}),
      ...(statusId !== undefined ? { placement: { statusId: statusId as string, rank: rank as string } } : {}),
    },
  }
}

/**
 * The Tasks routes. Board and list read the same `GET /tasks` (RN4); F2 adds
 * the move, F3 the panel. `DELETE` is here in F1 because RN5 is only
 * observable after a delete (card #20, C4). F4 (card #42) adds the boards:
 * `/tasks` stays the one path to a task, scoped by `boardId`, with no default
 * board hidden in the server; a task is found by its whole key (`CASA-3`),
 * unique across boards by RN9.
 */
export function registerTaskRoutes(app: FastifyInstance, store: TaskStore): void {
  app.get('/boards', async () => store.boards())

  app.post('/boards', async (request, reply) => {
    const body = request.body
    if (!isRecord(body) || typeof body.name !== 'string' || typeof body.prefix !== 'string') {
      return reply.code(400).send({
        errors: [{ field: '', message: 'o corpo deve ter name e prefix, os dois texto' }],
      })
    }
    try {
      return reply.code(201).send(await store.createBoard({ name: body.name, prefix: body.prefix }))
    } catch (error) {
      const refusal = refuseBoard(error)
      if (refusal) return reply.code(refusal.code).send(refusal.body)
      throw error
    }
  })

  app.patch('/boards/:id', async (request, reply) => {
    const parsed = parseBoardPatch(request.body)
    if ('errors' in parsed) return reply.code(400).send({ errors: parsed.errors })
    try {
      const updated = await store.updateBoard((request.params as { id: string }).id, parsed.patch)
      if (!updated) return reply.code(404).send(BOARD_NOT_FOUND)
      return updated
    } catch (error) {
      const refusal = refuseBoard(error)
      if (refusal) return reply.code(refusal.code).send(refusal.body)
      throw error
    }
  })

  // The statuses of a board (card #43). A new one is created under its board;
  // edited and deleted by its own id, unique across boards.
  app.post('/boards/:id/statuses', async (request, reply) => {
    const parsed = onlyText(request.body, ['name', 'category', 'color'], ['name', 'category', 'color'])
    if ('errors' in parsed) return reply.code(400).send({ errors: parsed.errors })
    const { name, category, color } = parsed.values as { name: string; category: string; color: string }
    try {
      const status = await store.addStatus((request.params as { id: string }).id, {
        name,
        category: category as never,
        color: color as never,
      })
      if (!status) return reply.code(404).send(BOARD_NOT_FOUND)
      return reply.code(201).send(status)
    } catch (error) {
      const refusal = refuseStatus(error)
      if (refusal) return reply.code(refusal.code).send(refusal.body)
      throw error
    }
  })

  app.patch('/statuses/:id', async (request, reply) => {
    const parsed = onlyText(request.body, ['name', 'color'], [])
    if ('errors' in parsed) return reply.code(400).send({ errors: parsed.errors })
    try {
      const status = await store.updateStatus((request.params as { id: string }).id, parsed.values as StatusPatch)
      if (!status) return reply.code(404).send(STATUS_NOT_FOUND)
      return status
    } catch (error) {
      const refusal = refuseStatus(error)
      if (refusal) return reply.code(refusal.code).send(refusal.body)
      throw error
    }
  })

  app.delete('/statuses/:id', async (request, reply) => {
    const { moveTo } = request.query as { moveTo?: unknown }
    if (moveTo !== undefined && (typeof moveTo !== 'string' || moveTo === '')) {
      return reply.code(400).send({ errors: [{ field: 'moveTo', message: 'deve ser o id de um status' }] })
    }
    try {
      const deleted = await store.deleteStatus((request.params as { id: string }).id, moveTo)
      if (!deleted) return reply.code(404).send(STATUS_NOT_FOUND)
      return reply.code(204).send()
    } catch (error) {
      const refusal = refuseStatus(error)
      if (refusal) return reply.code(refusal.code).send(refusal.body)
      throw error
    }
  })

  // Across boards (card #47); not `GET /tasks?q=`, which would mix the read of
  // one board (RN4) with the search of all of them.
  app.get('/tasks/search', async (request) => {
    const { q } = request.query as { q?: unknown }
    return { results: typeof q === 'string' ? await store.search(q) : [] }
  })

  app.get('/tasks', async (request, reply) => {
    const { boardId } = request.query as { boardId?: unknown }
    if (typeof boardId !== 'string' || boardId === '') return reply.code(400).send(BOARD_REQUIRED)
    const board = await store.board(boardId)
    if (!board) return reply.code(404).send(BOARD_NOT_FOUND)
    return board
  })

  app.post('/tasks', async (request, reply) => {
    const body = request.body
    if (isRecord(body) && (typeof body.boardId !== 'string' || body.boardId === '')) {
      return reply.code(400).send(BOARD_REQUIRED)
    }
    if (!isRecord(body) || typeof body.title !== 'string' || typeof body.statusId !== 'string') {
      return reply.code(400).send({
        errors: [{ field: '', message: 'o corpo deve ter boardId, title e statusId, os três texto' }],
      })
    }
    // Optional (card #48): the quick create chooses it; absent, the task is born "sem" (RN8).
    const { priority, labelIds } = body
    if (priority !== undefined && typeof priority !== 'number') {
      return reply.code(400).send({ errors: [{ field: 'priority', message: 'deve ser um número de 0 a 4' }] })
    }
    // Optional too (the label filter's C8): a task created inside a filter is born with its labels.
    if (labelIds !== undefined && !isIdList(labelIds)) {
      return reply.code(400).send({ errors: [{ field: 'labelIds', message: 'deve ser uma lista de ids' }] })
    }
    try {
      return reply.code(201).send(
        await store.create({
          boardId: body.boardId as string,
          title: body.title,
          statusId: body.statusId,
          ...(priority !== undefined ? { priority: priority as Priority } : {}),
          ...(labelIds !== undefined ? { labelIds } : {}),
        }),
      )
    } catch (error) {
      if (error instanceof BoardNotFoundError) return reply.code(404).send(BOARD_NOT_FOUND)
      if (error instanceof InvalidPriorityError) {
        return reply.code(400).send({ errors: [{ field: 'priority', message: error.message }] })
      }
      if (error instanceof TitleRequiredError) {
        return reply.code(400).send({ errors: [{ field: 'title', message: error.message }] })
      }
      if (error instanceof StatusNotFoundError) {
        return reply.code(400).send({ errors: [{ field: 'statusId', message: error.message }] })
      }
      if (error instanceof InvalidLabelError) {
        return reply.code(400).send({ errors: [{ field: 'labelIds', message: error.message }] })
      }
      throw error
    }
  })

  // One save, any subset (card #22): the board's drag sends a status with a
  // rank (computed by the screen with `placeAt`), the panel the fields the
  // person edited. A status without a rank is refused: the order is the
  // screen's to compute, never a default the server would guess.
  app.patch('/tasks/:key', async (request, reply) => {
    const key = parseKey((request.params as { key: string }).key)
    const parsed = parsePatch(request.body)
    if ('errors' in parsed) return reply.code(400).send({ errors: parsed.errors })
    try {
      const updated = key === null ? null : await store.update(key, parsed.patch)
      if (!updated) return reply.code(404).send({ error: 'tarefa não encontrada' })
      return updated
    } catch (error) {
      for (const [type, field] of REFUSALS) {
        if (error instanceof type) return reply.code(400).send({ errors: [{ field, message: error.message }] })
      }
      throw error
    }
  })

  // The comments of a task (card #45): read in a GET of their own, so the
  // board and the list stay one query (RN4) and never carry them.
  app.get('/tasks/:key/comments', async (request, reply) => {
    const key = parseKey((request.params as { key: string }).key)
    const comments = key === null ? null : await store.comments(key)
    if (!comments) return reply.code(404).send(TASK_NOT_FOUND)
    return comments
  })

  app.post('/tasks/:key/comments', async (request, reply) => {
    const key = parseKey((request.params as { key: string }).key)
    const parsed = parseComment(request.body)
    if ('errors' in parsed) return reply.code(400).send({ errors: parsed.errors })
    try {
      const comment = key === null ? null : await store.addComment(key, parsed.text)
      if (!comment) return reply.code(404).send(TASK_NOT_FOUND)
      return reply.code(201).send(comment)
    } catch (error) {
      if (error instanceof CommentRequiredError) {
        return reply.code(400).send({ errors: [{ field: 'body', message: error.message }] })
      }
      throw error
    }
  })

  app.delete('/tasks/:key/comments/:id', async (request, reply) => {
    const params = request.params as { key: string; id: string }
    const key = parseKey(params.key)
    const outcome = key === null ? 'task-not-found' : await store.deleteComment(key, params.id)
    if (outcome === 'task-not-found') return reply.code(404).send(TASK_NOT_FOUND)
    if (outcome === 'comment-not-found') return reply.code(404).send(COMMENT_NOT_FOUND)
    return reply.code(204).send()
  })

  app.delete('/tasks/:key', async (request, reply) => {
    const key = parseKey((request.params as { key: string }).key)
    if (key === null || !(await store.delete(key))) {
      return reply.code(404).send({ error: 'tarefa não encontrada' })
    }
    return reply.code(204).send()
  })
  // LAB-9: programs and focus. A program keeps its tasks (RN1), so a task's
  // own routes and answers do not change; its program is a read of its own.
  app.get('/programs', async () => store.programs())

  app.post('/programs', async (request, reply) => {
    const body = request.body
    const TEXT_FIELDS = ['objective', 'windowStart', 'windowEnd', 'exitWhen'] as const
    if (
      !isRecord(body) ||
      typeof body.name !== 'string' ||
      TEXT_FIELDS.some((field) => body[field] !== undefined && body[field] !== null && typeof body[field] !== 'string')
    ) {
      return reply.code(400).send({
        errors: [{ field: '', message: 'o corpo deve ter name, e objective, windowStart, windowEnd e exitWhen como texto' }],
      })
    }
    try {
      const program = parseNewProgram({
        name: body.name,
        objective: body.objective as string | undefined,
        windowStart: body.windowStart as string | null | undefined,
        windowEnd: body.windowEnd as string | null | undefined,
        exitWhen: body.exitWhen as string | undefined,
      })
      return reply.code(201).send(await store.createProgram(program))
    } catch (error) {
      if (error instanceof NameRequiredError) return reply.code(400).send({ errors: [{ field: 'name', message: error.message }] })
      if (error instanceof InvalidWindowError) {
        return reply.code(400).send({ errors: [{ field: error.field, message: error.message }] })
      }
      throw error
    }
  })

  // programa-estado: a program is closed (done, canceled) or reopened (active).
  app.patch('/programs/:id', async (request, reply) => {
    const body = request.body
    const status = isRecord(body) ? body.status : undefined
    if (!isProgramStatus(status)) {
      return reply.code(400).send({ errors: [{ field: 'status', message: 'o estado é active, done ou canceled' }] })
    }
    const program = await store.setProgramStatus((request.params as { id: string }).id, status)
    if (!program) return reply.code(404).send(PROGRAM_NOT_FOUND)
    return program
  })

  // programa-labels: the global labels on a program, the whole set replaced.
  app.put('/programs/:id/labels', async (request, reply) => {
    const labelIds = isRecord(request.body) ? request.body.labelIds : undefined
    if (!isIdList(labelIds)) {
      return reply.code(400).send({ errors: [{ field: 'labelIds', message: 'deve ser uma lista de ids' }] })
    }
    try {
      const program = await store.setProgramLabels((request.params as { id: string }).id, labelIds)
      if (!program) return reply.code(404).send(PROGRAM_NOT_FOUND)
      return program
    } catch (error) {
      if (error instanceof InvalidLabelError) {
        return reply.code(400).send({ errors: [{ field: 'labelIds', message: error.message }] })
      }
      throw error
    }
  })

  // programa-comentarios: a program's own comments, the routes of a task's
  // (card #45) with the program's id in place of the key.
  app.get('/programs/:id/comments', async (request, reply) => {
    const comments = await store.programComments((request.params as { id: string }).id)
    if (!comments) return reply.code(404).send(PROGRAM_NOT_FOUND)
    return comments
  })

  app.post('/programs/:id/comments', async (request, reply) => {
    const parsed = parseComment(request.body)
    if ('errors' in parsed) return reply.code(400).send({ errors: parsed.errors })
    try {
      const comment = await store.addProgramComment((request.params as { id: string }).id, parsed.text)
      if (!comment) return reply.code(404).send(PROGRAM_NOT_FOUND)
      return reply.code(201).send(comment)
    } catch (error) {
      if (error instanceof CommentRequiredError) {
        return reply.code(400).send({ errors: [{ field: 'body', message: error.message }] })
      }
      throw error
    }
  })

  app.delete('/programs/:id/comments/:commentId', async (request, reply) => {
    const params = request.params as { id: string; commentId: string }
    const outcome = await store.deleteProgramComment(params.id, params.commentId)
    if (outcome === 'program-not-found') return reply.code(404).send(PROGRAM_NOT_FOUND)
    if (outcome === 'comment-not-found') return reply.code(404).send(COMMENT_NOT_FOUND)
    return reply.code(204).send()
  })

  app.post('/programs/:id/tasks', async (request, reply) => {
    const body = request.body
    const key = isRecord(body) && typeof body.key === 'string' ? parseKey(body.key.trim().toUpperCase()) : null
    if (key === null) return reply.code(400).send({ errors: [{ field: 'key', message: 'a chave é como LAB-5' }] })
    try {
      const program = await store.addToProgram((request.params as { id: string }).id, key)
      if (!program) return reply.code(404).send(PROGRAM_NOT_FOUND)
      return program
    } catch (error) {
      if (error instanceof TaskNotFoundError) return reply.code(404).send(TASK_NOT_FOUND)
      if (error instanceof TaskInOtherProgramError) return reply.code(409).send({ error: error.message })
      throw error
    }
  })

  app.get('/tasks/:key/program', async (request, reply) => {
    const key = parseKey((request.params as { key: string }).key.toUpperCase())
    const found = key === null ? null : await store.programOf(key)
    if (!found) return reply.code(404).send(TASK_NOT_FOUND)
    return found
  })

  app.get('/focus', async () => store.focus())

  app.put('/focus', async (request, reply) => {
    const body = request.body
    if (!isRecord(body) || (body.program === undefined) === (body.task === undefined)) {
      return reply.code(400).send({ errors: [{ field: '', message: 'o corpo diz program ou task, um dos dois' }] })
    }
    const level = body.level
    if (level !== null && !isFocusLevel(level)) {
      return reply.code(400).send({ errors: [{ field: 'level', message: 'o foco é P0, P1 ou P2' }] })
    }
    let target: FocusTarget
    if (typeof body.program === 'string') target = { program: body.program }
    else {
      const key = typeof body.task === 'string' ? parseKey(body.task.trim().toUpperCase()) : null
      if (key === null) return reply.code(400).send({ errors: [{ field: 'task', message: 'a chave é como LAB-5' }] })
      target = { task: key }
    }
    try {
      const found = await store.setFocus(target, level)
      if (!found) return reply.code(404).send({ error: 'program' in target ? 'programa não encontrado' : TASK_NOT_FOUND.error })
      return reply.code(204).send()
    } catch (error) {
      if (error instanceof TaskInProgramFocusError || error instanceof ClosedProgramFocusError) {
        return reply.code(409).send({ error: error.message })
      }
      throw error
    }
  })
}
