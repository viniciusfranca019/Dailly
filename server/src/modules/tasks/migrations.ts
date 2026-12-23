import type { Migration } from '../../shell/module.js'

/**
 * The Tasks slice of the `user_version`: 5 after Entries' 4 (the `kind` column
 * this facet hangs off), then 8 for the boards (F4, card #42), 9 for the
 * comments (F7, card #45), 10 for the statuses of each board (F5, card #43),
 * 11 for programs and focus (LAB-9), 12 for the comments of a program, 13 for
 * the status of a program and 14 for its labels.
 *
 * - `task_statuses` is seeded with the five fixed statuses of the v1; the
 *   category has a CHECK because rules read it, never the name (RN2). The
 *   seed is `DEFAULT_STATUSES` of `@dailly/tasks-core`, and the contract suite
 *   fails if the two drift.
 * - `tasks` is the facet: the Entry's id as its key, gone with the Entry.
 * - `task_counter` holds the last key handed out, so deleting the highest
 *   task does not give its key back (RN5); `MAX(key) + 1` would. Migration 8
 *   moves it into each board and drops it.
 *
 * Migration 8 (F4):
 *
 * - `task_boards` holds each board with its own counter; `prefix` is the one
 *   new tasks take. `task_board_prefixes` holds every prefix a board ever
 *   used (RN9): the refusal reads it, not `task_boards`, so a prefix left
 *   behind stays reserved.
 * - The board "Tasks" (id `tasks`, prefix T) is seeded with the counter of
 *   the v1, so the next task after T-9 is T-10 even if T-9 was deleted
 *   (RN10, RN5).
 * - `tasks` is rebuilt to gain `board_id` and `key_prefix`, the prefix frozen
 *   on the task (RN5). SQLite cannot add a NOT NULL foreign key nor swap a
 *   UNIQUE in place, hence the copy; every row, key and status is kept and
 *   lands in the board `tasks` with prefix T. `entries` is not touched.
 *
 * Migration 9 (F7): `task_comments`, the comments of a task (P4 of the PRD:
 * not Entries, so they never reach the Daily Log, RN14). `entry_id` is the
 * task's Entry, and the foreign key points at `entries`, not at `tasks`: a
 * later rebuild of `tasks` (the copy-and-rename above) drops that table, and
 * with `foreign_keys` on a cascade from it would take every comment along.
 * Deleting a task deletes its Entry, so the cascade still takes its comments.
 *
 * Migration 10 (F5): `task_statuses` becomes per board, rebuilt to gain
 * `board_id` and `color`, with UNIQUE (`board_id`, `name`); `position` becomes
 * `created_order`, the order of creation (the column order is the category's,
 * then the creation's, RN11). The five of the v1 go to the board `tasks` with
 * the same ids, where `tasks.status_id` already points (RN10). Every other
 * board (made in F4) gets its own five, with ids `<board>:<old id>`, and its
 * tasks point at them; no task changes key, rank nor "concluída em".
 * `tasks` is rebuilt in the same step, pointing at the new table from the
 * start: with `foreign_keys` on, dropping the old `task_statuses` while
 * `tasks` still pointed at it would count every task as an orphan, deferred
 * or not. Renaming the new table then rewrites that reference to
 * `task_statuses`. The comments point at `entries`, so the rebuild does not
 * touch them (migration 9).
 */
export const TASKS_MIGRATIONS: readonly Migration[] = [
  {
    version: 5,
    up: `
      CREATE TABLE task_statuses (
        id       TEXT PRIMARY KEY,
        name     TEXT NOT NULL,
        category TEXT NOT NULL
                 CHECK (category IN ('backlog', 'unstarted', 'started', 'completed', 'canceled')),
        position INTEGER NOT NULL
      );
      INSERT INTO task_statuses (id, name, category, position) VALUES
        ('backlog',  'Backlog',   'backlog',   0),
        ('todo',     'A fazer',   'unstarted', 1),
        ('doing',    'Fazendo',   'started',   2),
        ('done',     'Feito',     'completed', 3),
        ('canceled', 'Cancelado', 'canceled',  4);

      CREATE TABLE tasks (
        entry_id     TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
        key          INTEGER NOT NULL UNIQUE,
        title        TEXT NOT NULL,
        status_id    TEXT NOT NULL REFERENCES task_statuses(id),
        priority     INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 4),
        rank         TEXT NOT NULL,
        completed_at TEXT
      );
      CREATE INDEX idx_tasks_status_rank ON tasks(status_id, rank);

      CREATE TABLE task_counter (
        id       INTEGER PRIMARY KEY CHECK (id = 1),
        last_key INTEGER NOT NULL
      );
      INSERT INTO task_counter (id, last_key) VALUES (1, 0);
    `,
  },
  {
    version: 8,
    up: `
      CREATE TABLE task_boards (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        prefix     TEXT NOT NULL UNIQUE,
        counter    INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE task_board_prefixes (
        prefix   TEXT PRIMARY KEY,
        board_id TEXT NOT NULL REFERENCES task_boards(id)
      );
      INSERT INTO task_boards (id, name, prefix, counter, created_at)
        SELECT 'tasks', 'Tasks', 'T', last_key, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          FROM task_counter WHERE id = 1;
      INSERT INTO task_board_prefixes (prefix, board_id) VALUES ('T', 'tasks');
      DROP TABLE task_counter;

      CREATE TABLE tasks_v8 (
        entry_id     TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
        board_id     TEXT NOT NULL REFERENCES task_boards(id),
        key          INTEGER NOT NULL,
        key_prefix   TEXT NOT NULL,
        title        TEXT NOT NULL,
        status_id    TEXT NOT NULL REFERENCES task_statuses(id),
        priority     INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 4),
        rank         TEXT NOT NULL,
        completed_at TEXT,
        UNIQUE (board_id, key),
        UNIQUE (key_prefix, key)
      );
      INSERT INTO tasks_v8 (entry_id, board_id, key, key_prefix, title, status_id, priority, rank, completed_at)
        SELECT entry_id, 'tasks', key, 'T', title, status_id, priority, rank, completed_at FROM tasks;
      DROP TABLE tasks;
      ALTER TABLE tasks_v8 RENAME TO tasks;
      CREATE INDEX idx_tasks_board_status_rank ON tasks(board_id, status_id, rank);
    `,
  },
  {
    version: 9,
    up: `
      CREATE TABLE task_comments (
        id         TEXT PRIMARY KEY,
        entry_id   TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
        body       TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_task_comments_entry_created ON task_comments(entry_id, created_at);
    `,
  },
  {
    version: 10,
    up: `
      CREATE TABLE task_statuses_v10 (
        id            TEXT PRIMARY KEY,
        board_id      TEXT NOT NULL REFERENCES task_boards(id),
        name          TEXT NOT NULL,
        category      TEXT NOT NULL
                      CHECK (category IN ('backlog', 'unstarted', 'started', 'completed', 'canceled')),
        color         TEXT NOT NULL
                      CHECK (color IN ('blue', 'green', 'yellow', 'orange', 'red', 'purple', 'pink', 'gray')),
        created_order INTEGER NOT NULL,
        UNIQUE (board_id, name)
      );
      INSERT INTO task_statuses_v10 (id, board_id, name, category, color, created_order)
        SELECT s.id, 'tasks', s.name, s.category,
               CASE s.category WHEN 'started' THEN 'yellow' WHEN 'completed' THEN 'blue' ELSE 'gray' END,
               s.position + 1
          FROM task_statuses s;
      INSERT INTO task_statuses_v10 (id, board_id, name, category, color, created_order)
        SELECT b.id || ':' || s.id, b.id, s.name, s.category,
               CASE s.category WHEN 'started' THEN 'yellow' WHEN 'completed' THEN 'blue' ELSE 'gray' END,
               s.position + 1
          FROM task_boards b CROSS JOIN task_statuses s
         WHERE b.id <> 'tasks';

      CREATE TABLE tasks_v10 (
        entry_id     TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
        board_id     TEXT NOT NULL REFERENCES task_boards(id),
        key          INTEGER NOT NULL,
        key_prefix   TEXT NOT NULL,
        title        TEXT NOT NULL,
        status_id    TEXT NOT NULL REFERENCES task_statuses_v10(id),
        priority     INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 4),
        rank         TEXT NOT NULL,
        completed_at TEXT,
        UNIQUE (board_id, key),
        UNIQUE (key_prefix, key)
      );
      INSERT INTO tasks_v10 (entry_id, board_id, key, key_prefix, title, status_id, priority, rank, completed_at)
        SELECT entry_id, board_id, key, key_prefix, title,
               CASE board_id WHEN 'tasks' THEN status_id ELSE board_id || ':' || status_id END,
               priority, rank, completed_at
          FROM tasks;

      DROP TABLE tasks;
      DROP TABLE task_statuses;
      ALTER TABLE task_statuses_v10 RENAME TO task_statuses;
      ALTER TABLE tasks_v10 RENAME TO tasks;
      CREATE INDEX idx_task_statuses_board ON task_statuses(board_id, created_order);
      CREATE INDEX idx_tasks_board_status_rank ON tasks(board_id, status_id, rank);
    `,
  },
  {
    // LAB-9: programs and focus. Additive: `tasks` and `entries` are not touched.
    // A program keeps its tasks (RN1), and `entry_id` as the members' key is
    // what holds a task to one program. Focus names a program or a task, never
    // both. `entry_id` points at `entries`, not at `tasks`, for migration 9's
    // reason: a later copy-and-rename of `tasks` would cascade and empty these
    // tables. Deleting a task deletes its Entry, so its rows still go with it.
    version: 11,
    up: `
      CREATE TABLE task_programs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        objective TEXT NOT NULL DEFAULT '',
        window_start TEXT,
        window_end TEXT,
        exit_when TEXT NOT NULL DEFAULT '',
        created_order INTEGER NOT NULL
      );
      CREATE TABLE task_program_members (
        entry_id TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
        program_id TEXT NOT NULL REFERENCES task_programs(id) ON DELETE CASCADE,
        joined_order INTEGER NOT NULL
      );
      CREATE INDEX idx_task_program_members_program ON task_program_members(program_id, joined_order);
      CREATE TABLE task_focus (
        program_id TEXT UNIQUE REFERENCES task_programs(id) ON DELETE CASCADE,
        entry_id TEXT UNIQUE REFERENCES entries(id) ON DELETE CASCADE,
        level TEXT NOT NULL CHECK (level IN ('P0', 'P1', 'P2')),
        set_order INTEGER NOT NULL,
        CHECK ((program_id IS NULL) <> (entry_id IS NULL))
      );
    `,
  },
  {
    // programa-comentarios: a program's own comments, the shape of
    // `task_comments` (migration 9), not Entries, so they never reach the Daily
    // Log (RN14). Additive: `task_comments` is not touched, and a program's
    // comments go with it.
    version: 12,
    up: `
      CREATE TABLE task_program_comments (
        id         TEXT PRIMARY KEY,
        program_id TEXT NOT NULL REFERENCES task_programs(id) ON DELETE CASCADE,
        body       TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX idx_task_program_comments_program_created ON task_program_comments(program_id, created_at);
    `,
  },
  {
    // programa-estado: where a program stands. Additive: the programs that
    // exist are active, and the CHECK holds the core's `PROGRAM_STATUSES`.
    version: 13,
    up: `
      ALTER TABLE task_programs ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'done', 'canceled'));
    `,
  },
  {
    // programa-labels: the global labels a program carries (RN13). A program is
    // not an Entry, so `entry_labels` cannot hold them. Additive; a label or a
    // program deleted takes its rows with it.
    version: 14,
    up: `
      CREATE TABLE task_program_labels (
        program_id TEXT NOT NULL REFERENCES task_programs(id) ON DELETE CASCADE,
        label_id   TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
        PRIMARY KEY (program_id, label_id)
      );
      CREATE INDEX idx_task_program_labels_label ON task_program_labels(label_id);
    `,
  },
]
