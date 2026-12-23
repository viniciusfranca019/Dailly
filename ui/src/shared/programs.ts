import type {
  FocusBoard,
  FocusLevel,
  NewProgram,
  Program,
  ProgramStatus,
  ProgramWithTasks,
  TaskComment,
  TaskKey,
} from '@dailly/tasks-core'

/** What focus is set on, as the screen names it: a program by id, or a task by its whole key. */
export type FocusTargetRef = { readonly program: string } | { readonly task: string }

/**
 * Programs and focus (LAB-9), the port the Tasks module consumes. A refusal
 * (a task already in another program, a task of a program put in focus) is
 * thrown with the server's message, which the screen shows as it comes.
 */
export interface ProgramsPort {
  /** Every program with its tasks, by creation. */
  programs(): Promise<readonly ProgramWithTasks[]>
  /** The input already parsed by `parseNewProgram`, so the form refuses before the call. */
  createProgram(input: NewProgram): Promise<Program>
  /** `null` when the program is gone; throws on a task that does not exist or sits in another program. */
  addToProgram(programId: string, key: string): Promise<ProgramWithTasks | null>
  /** The task's program, `{ program: null }` when it has none, `null` when the task is gone. */
  programOf(key: TaskKey): Promise<{ readonly program: Program | null } | null>
  /** Close (done, canceled) or reopen (active) a program; `null` when it is gone (programa-estado). */
  setProgramStatus(programId: string, status: ProgramStatus): Promise<Program | null>
  /**
   * Replace the labels on a program (programa-labels); `null` when it is gone,
   * throws on a label that does not exist.
   */
  setProgramLabels(programId: string, labelIds: readonly string[]): Promise<Program | null>
  focus(): Promise<FocusBoard>
  /** `false` when the target is gone; throws for a task of a program or a level on a closed program. */
  setFocus(target: FocusTargetRef, level: FocusLevel | null): Promise<boolean>
  /** The program's own comments, oldest first (programa-comentarios); `null` when the program is gone. */
  programComments(programId: string): Promise<readonly TaskComment[] | null>
  /** `null` when the program is gone; throws on a refusal (an empty body). */
  addProgramComment(programId: string, body: string): Promise<TaskComment | null>
  /** `false` when the comment or its program was already gone. */
  deleteProgramComment(programId: string, id: string): Promise<boolean>
}

export type {
  FocusBoard,
  FocusItem,
  FocusLevel,
  NewProgram,
  Program,
  ProgramStatus,
  ProgramTask,
  ProgramWithTasks,
} from '@dailly/tasks-core'
