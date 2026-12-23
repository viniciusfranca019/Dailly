import type { Label } from '@dailly/domain'
import { PROGRAM_STATUSES, type Program, type ProgramWithTasks, type TaskComment } from '@dailly/tasks-core'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { Api } from './api.js'
import { answer } from './answer.js'
import type { LabelBook } from './labels.js'

/**
 * The Programs tools (programa-comentarios): find a program and read, write
 * and delete its own comments, so the next session of a program reads what was
 * said on it; and close or reopen it (programa-estado), so the session that
 * ends a program says so; and set its labels, by name (programa-labels). Creating a program, taking tasks into it and focus
 * stay on the screen.
 *
 * A program is named by its id, as a task is by its key: the name can change,
 * the id cannot. `list_programs` is where a session finds the id. The API's
 * refusals ("programa não encontrado", "o comentário é obrigatório") reach the
 * tool as they are.
 */
export function registerProgramTools(server: McpServer, api: Api, labels: LabelBook): void {
  /** The program as a person reads it: its labels by name, not by id. */
  const view = <P extends Program>({ labelIds, ...program }: P, known: readonly Label[]) => ({
    ...program,
    labels: labels.namesOf(labelIds, known),
  })
  const programArg = z.string().describe('O id do programa, como list_programs o dá')
  const commentsPath = (program: string) => `/programs/${encodeURIComponent(program)}/comments`

  server.registerTool(
    'list_programs',
    {
      title: 'Listar programas',
      description: 'Os programas, por ordem de criação: id, nome, objetivo, janela, "sai quando", foco, estado (active, done, canceled), labels (pelo nome) e as tarefas (chave, título e status).',
      annotations: { readOnlyHint: true },
    },
    async () => {
      const [programs, known] = await Promise.all([api('/programs') as Promise<ProgramWithTasks[]>, labels.list()])
      return answer(programs.map((program) => view(program, known)))
    },
  )

  server.registerTool(
    'set_program_status',
    {
      title: 'Mudar estado do programa',
      description:
        'Conclui (done), cancela (canceled) ou reabre (active) o programa. Concluído ou cancelado sai do foco, e só volta ao foco reaberto.',
      inputSchema: { program: programArg, status: z.enum(PROGRAM_STATUSES) },
      annotations: { destructiveHint: false },
    },
    async ({ program, status }) => {
      const updated = (await api(`/programs/${encodeURIComponent(program)}`, { method: 'PATCH', body: { status } })) as Program
      return answer(view(updated, await labels.list()))
    },
  )

  server.registerTool(
    'set_program_labels',
    {
      title: 'Definir labels do programa',
      description:
        'Define as labels do programa, pelo nome: a lista toda, então a que ficar de fora sai, e vazia tira todas. São as labels globais, as mesmas das tarefas; uma nova nasce com create_label.',
      inputSchema: { program: programArg, labels: z.array(z.string()) },
      annotations: { destructiveHint: false },
    },
    async ({ program, labels: names }) => {
      const known = await labels.list()
      const body = { labelIds: await labels.idsOf(names, known) }
      const updated = (await api(`/programs/${encodeURIComponent(program)}/labels`, { method: 'PUT', body })) as Program
      return answer(view(updated, known))
    },
  )

  server.registerTool(
    'list_program_comments',
    {
      title: 'Ler comentários do programa',
      description: 'Os comentários do próprio programa, do mais antigo ao mais novo. Não traz os das tarefas dele.',
      inputSchema: { program: programArg },
      annotations: { readOnlyHint: true },
    },
    async ({ program }) => answer((await api(commentsPath(program))) as TaskComment[]),
  )

  server.registerTool(
    'add_program_comment',
    {
      title: 'Comentar programa',
      description: 'Acrescenta um comentário (markdown) ao programa.',
      inputSchema: { program: programArg, body: z.string() },
      annotations: { destructiveHint: false },
    },
    async ({ program, body }) => answer((await api(commentsPath(program), { method: 'POST', body: { body } })) as TaskComment),
  )

  server.registerTool(
    'delete_program_comment',
    {
      title: 'Apagar comentário do programa',
      description: 'Apaga um comentário do programa, pelo id. Não volta.',
      inputSchema: { program: programArg, id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ program, id }) => {
      await api(`${commentsPath(program)}/${encodeURIComponent(id)}`, { method: 'DELETE' })
      return answer({ deleted: id })
    },
  )
}
