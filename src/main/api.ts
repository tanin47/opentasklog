import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import type {
  AppData,
  Invoice,
  InvoiceItem,
  InvoiceItemPatch,
  InvoiceParty,
  InvoicePatch,
  InvoiceProvider,
  InvoiceSend,
  InvoiceSender,
  InvoiceSide,
  InvoiceSummary,
  PastInvoiceParty,
  Project,
  ProjectInput,
  ChecklistItem,
  ChecklistItemPatch,
  ChecklistKind,
  ExternalMeeting,
  ExternalSource,
  MeetingInput,
  MeetingTime,
  RepeatRule,
  RunningEntry,
  MeetingAlert,
  Task,
  TaskKind,
  TaskPatch,
  TimeEntry,
} from '../shared/types'
import { formatDateSpan } from '../shared/format'
import { transaction } from './database'
import { addDays, daysBetween, localDate, nextOccurrence, parseRepeat, storeRepeat, type StoredRepeatRule } from './repeat'
import { uuidv7 } from './uuid'

export type Api = ReturnType<typeof createApi>

export const MEETING_HORIZON_DAYS = 56

type Series = {
  id: string
  projectId: string | null
  title: string
  rule: string
  endDate: string | null
  startMinute: number
  durationMs: number
  generatedThrough: string
}

export function createApi(db: DatabaseSync) {
  const all = <T>(sql: string, ...params: SQLInputValue[]): T[] =>
    db.prepare(sql).all(...params).map((row) => ({ ...row }) as T)
  const get = <T>(sql: string, ...params: SQLInputValue[]): T | null => {
    const row = db.prepare(sql).get(...params)
    return row ? ({ ...row } as T) : null
  }
  const run = (sql: string, ...params: SQLInputValue[]) => db.prepare(sql).run(...params)

  const requireText = (value: string, field: string) => {
    const text = value.trim()
    if (!text) throw new Error(`${field} can't be empty`)
    return text
  }

  const externalSource = (id: string) =>
    get<{ source: ExternalSource | null }>('SELECT external_source AS source FROM tasks WHERE id = ?', id)?.source ?? null

  const sourceName: Record<ExternalSource, string> = { google: 'Google Calendar' }

  const requireTask = (id: string): TaskKind => {
    const task = get<{ kind: TaskKind }>('SELECT kind FROM tasks WHERE id = ? AND deleted_at IS NULL', id)
    if (!task) throw new Error('Task not found')
    return task.kind
  }

  const counted = "(t.kind = 'task' OR (t.done_at IS NOT NULL AND t.canceled_at IS NULL))"

  const entryTask = (id: string) =>
    get<{ taskId: string; kind: TaskKind; endedAt: number | null }>(
      `SELECT e.task_id AS taskId, t.kind, e.ended_at AS endedAt FROM time_entries e JOIN tasks t ON t.id = e.task_id
       WHERE e.id = ? AND e.deleted_at IS NULL`,
      id,
    )

  const requireProject = (id: string) => {
    if (!get('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', id)) throw new Error('Project not found')
  }

  const requireInvoice = (id: string) => {
    if (!get('SELECT id FROM invoices WHERE id = ? AND deleted_at IS NULL', id)) throw new Error('Invoice not found')
  }

  const nextInvoiceNumber = () => {
    const numbers = all<{ number: string }>('SELECT number FROM invoices WHERE deleted_at IS NULL')
    const max = numbers.reduce((m, { number }) => Math.max(m, Number(/(\d+)\D*$/.exec(number)?.[1] ?? 0)), 0)
    return `INV-${String(max + 1).padStart(4, '0')}`
  }

  const partyFields = (side: InvoiceSide) =>
    side === 'from' ? (['name', 'email', 'address', 'phone', 'logo'] as const) : (['name', 'email', 'address', 'phone'] as const)
  const partyColumns = (side: InvoiceSide) => partyFields(side).map((f) => `${side}_${f} AS ${f}`).join(', ')

  const nextItemPosition = (invoiceId: string) =>
    (get<{ position: number }>('SELECT COALESCE(MAX(position), 0) + 1 AS position FROM invoice_items WHERE invoice_id = ?', invoiceId)!)
      .position

  const stopRunning = (at: number) =>
    run(
      'UPDATE time_entries SET ended_at = MAX(started_at, ?), updated_at = ? WHERE ended_at IS NULL AND deleted_at IS NULL',
      at,
      at,
    )

  const runningTaskIds = () =>
    all<{ taskId: string }>('SELECT task_id AS taskId FROM time_entries WHERE ended_at IS NULL AND deleted_at IS NULL').map((e) => e.taskId)

  const entryTaskIds = (id: string) => all<{ taskId: string }>('SELECT task_id AS taskId FROM time_entries WHERE id = ?', id).map((e) => e.taskId)

  const taskItem = (taskId: string) => {
    const task = get<{ title: string; trackedMs: number; firstStart: number | null; lastEnd: number | null }>(
      `SELECT t.title, COALESCE(SUM(e.ended_at - e.started_at), 0) AS trackedMs, MIN(e.started_at) AS firstStart, MAX(e.ended_at) AS lastEnd
       FROM tasks t LEFT JOIN time_entries e ON e.task_id = t.id AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL AND ${counted}
       WHERE t.id = ? GROUP BY t.id`,
      taskId,
    )
    if (!task) return null
    const span = task.firstStart !== null && task.lastEnd !== null ? formatDateSpan(task.firstStart, task.lastEnd) : null
    return { description: span ? `${task.title} (${span})` : task.title, quantity: Math.round(task.trackedMs / 36000) / 100 }
  }

  const syncItems = (taskIds: string[]) => {
    const now = Date.now()
    for (const taskId of new Set(taskIds)) {
      const item = taskItem(taskId)
      if (!item) continue
      run(
        `UPDATE invoice_items SET description = ?, quantity = ?, updated_at = ?
         WHERE task_id = ? AND deleted_at IS NULL AND (description != ? OR quantity != ?)`,
        item.description, item.quantity, now, taskId, item.description, item.quantity,
      )
    }
  }

  const mergeOverlaps = (taskIds: string[]) => {
    const now = Date.now()
    for (const taskId of new Set(taskIds)) {
      let current: { id: string; startedAt: number; endedAt: number } | null = null
      for (const entry of all<{ id: string; startedAt: number; endedAt: number }>(
        `SELECT id, started_at AS startedAt, ended_at AS endedAt FROM time_entries
         WHERE task_id = ? AND deleted_at IS NULL AND ended_at IS NOT NULL ORDER BY started_at, id`,
        taskId,
      )) {
        if (current && entry.startedAt < current.endedAt) {
          if (entry.endedAt > current.endedAt) {
            current.endedAt = entry.endedAt
            run('UPDATE time_entries SET ended_at = ?, updated_at = ? WHERE id = ?', current.endedAt, now, current.id)
          }
          run('UPDATE time_entries SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, entry.id)
        } else {
          current = entry
        }
      }
    }
  }

  const syncingItems = (taskIds: string[], change: () => void) => {
    change()
    mergeOverlaps(taskIds)
    syncItems(taskIds)
  }

  const validateProject = (input: ProjectInput) => {
    if (input.hourlyRateCents !== null && (!Number.isInteger(input.hourlyRateCents) || input.hourlyRateCents < 0)) {
      throw new Error('Hourly rate must be a positive amount')
    }
    return { ...input, name: requireText(input.name, 'Project name'), client: input.client.trim() }
  }

  const validateDate = (value: string | null, field: string) => {
    if (value === null) return null
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
    const date = match && new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]))
    if (!date || date.toISOString().slice(0, 10) !== value) throw new Error(`${field} must be a valid date`)
    return value
  }

  const validateRange = (startedAt: number, endedAt: number) => {
    if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) throw new Error('Invalid time')
    if (endedAt <= startedAt) throw new Error('End must be after start')
  }

  const softDeleteTask = (id: string, now: number) => {
    run(
      'UPDATE time_entries SET ended_at = COALESCE(ended_at, MAX(started_at, ?)), deleted_at = ?, updated_at = ? WHERE task_id = ? AND deleted_at IS NULL',
      now, now, now, id,
    )
    run('UPDATE attachments SET deleted_at = ?, updated_at = ? WHERE task_id = ? AND deleted_at IS NULL', now, now, id)
    run('UPDATE checklist_items SET deleted_at = ?, updated_at = ? WHERE task_id = ? AND deleted_at IS NULL', now, now, id)
    run('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id)
  }

  const occurrenceStart = (date: string, startMinute: number) => {
    const [y, m, d] = date.split('-').map(Number)
    return new Date(y, m - 1, d, 0, startMinute).getTime()
  }

  const insertOccurrence = (series: Series, date: string, now: number) => {
    const id = uuidv7(now)
    const inserted = run(
      `INSERT OR IGNORE INTO tasks (id, kind, project_id, title, due_date, series_id, occurrence_date, created_at, updated_at)
       VALUES (?, 'meeting', ?, ?, ?, ?, ?, ?, ?)`,
      id, series.projectId, series.title, date, series.id, date, now, now,
    )
    if (!inserted.changes) return 0
    const startedAt = occurrenceStart(date, series.startMinute)
    run(
      'INSERT INTO time_entries (id, task_id, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      uuidv7(now), id, startedAt, startedAt + series.durationMs, now, now,
    )
    return 1
  }

  const seriesColumns = `id, project_id AS projectId, title, repeat_rule AS rule, end_date AS endDate, start_minute AS startMinute,
    duration_ms AS durationMs, generated_through AS generatedThrough`

  const extendSeries = (through: string, now: number) => {
    let created = 0
    for (const series of all<Series>(`SELECT ${seriesColumns} FROM meeting_series WHERE deleted_at IS NULL`)) {
      const rule = JSON.parse(series.rule) as StoredRepeatRule
      const limit = series.endDate !== null && series.endDate < through ? series.endDate : through
      let reached = series.generatedThrough
      for (let date = nextOccurrence(rule, reached); date <= limit; date = nextOccurrence(rule, date)) {
        created += insertOccurrence(series, date, now)
        reached = date
      }
      if (reached !== series.generatedThrough) {
        run('UPDATE meeting_series SET generated_through = ?, updated_at = ? WHERE id = ?', reached, now, series.id)
      }
    }
    return created
  }

  const horizon = (now: number) => addDays(localDate(now), MEETING_HORIZON_DAYS)

  const validateUntil = (until: string | null, from: string) => {
    validateDate(until, 'End date')
    if (until !== null && until < from) throw new Error("A meeting can't stop repeating before it starts")
    return until
  }

  const startSeries = (taskId: string, rule: RepeatRule, until: string | null, now: number) => {
    const task = get<{ projectId: string | null; title: string; startedAt: number; endedAt: number }>(
      `SELECT t.project_id AS projectId, t.title, e.started_at AS startedAt, e.ended_at AS endedAt
       FROM tasks t JOIN time_entries e ON e.task_id = t.id AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL WHERE t.id = ?`,
      taskId,
    )!
    const date = localDate(task.startedAt)
    const stored = storeRepeat({ ...rule, from: 'due' }, date)
    const start = new Date(task.startedAt)
    const id = uuidv7(now)
    run(
      `INSERT INTO meeting_series (id, project_id, title, repeat_rule, start_date, end_date, start_minute, duration_ms, generated_through, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, task.projectId, task.title, JSON.stringify(stored), date, validateUntil(until, date),
      start.getHours() * 60 + start.getMinutes(), task.endedAt - task.startedAt, date, now, now,
    )
    run('UPDATE tasks SET series_id = ?, occurrence_date = ?, updated_at = ? WHERE id = ?', id, date, now, taskId)
    extendSeries(horizon(now), now)
  }

  const occurrence = (taskId: string) =>
    get<{ seriesId: string; occurrenceDate: string; startDate: string }>(
      `SELECT t.series_id AS seriesId, t.occurrence_date AS occurrenceDate, s.start_date AS startDate
       FROM tasks t JOIN meeting_series s ON s.id = t.series_id AND s.deleted_at IS NULL
       WHERE t.id = ? AND t.kind = 'meeting' AND t.occurrence_date IS NOT NULL`,
      taskId,
    )

  const endSeriesBefore = (taskId: string, now: number) => {
    const current = occurrence(taskId)
    if (!current) return
    if (current.occurrenceDate <= current.startDate) {
      run('UPDATE meeting_series SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, current.seriesId)
    } else {
      run(
        'UPDATE meeting_series SET end_date = ?, updated_at = ? WHERE id = ?',
        addDays(current.occurrenceDate, -1), now, current.seriesId,
      )
    }
    for (const { id } of all<{ id: string }>(
      `SELECT id FROM tasks WHERE series_id = ? AND occurrence_date > ? AND done_at IS NULL AND deleted_at IS NULL`,
      current.seriesId, current.occurrenceDate,
    )) {
      softDeleteTask(id, now)
    }
    run('UPDATE tasks SET series_id = NULL, occurrence_date = NULL, updated_at = ? WHERE id = ?', now, taskId)
  }

  return {
    getData(weekStart: number): AppData {
      const now = Date.now()
      transaction(db, () => extendSeries(horizon(now), now))
      const projects = all<Project>(
        `SELECT p.id, p.name, p.color, p.client, p.hourly_rate_cents AS hourlyRateCents,
           COALESCE((
             SELECT SUM(e.ended_at - e.started_at) FROM time_entries e JOIN tasks t ON t.id = e.task_id
             WHERE t.project_id = p.id AND t.deleted_at IS NULL AND e.deleted_at IS NULL
               AND e.ended_at IS NOT NULL AND e.started_at >= ? AND ${counted}
           ), 0) AS weekMs
         FROM projects p WHERE p.deleted_at IS NULL ORDER BY p.name COLLATE NOCASE`,
        weekStart,
      )
      const taskInvoices = new Map<string, Task['invoices']>()
      for (const row of all<{ taskId: string; id: string; number: string }>(
        `SELECT DISTINCT ii.task_id AS taskId, i.id, i.number, i.issue_date, i.created_at
         FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id AND i.deleted_at IS NULL
         WHERE ii.task_id IS NOT NULL AND ii.deleted_at IS NULL ORDER BY i.issue_date, i.created_at`,
      )) {
        taskInvoices.set(row.taskId, [...(taskInvoices.get(row.taskId) ?? []), { id: row.id, number: row.number }])
      }
      const checklists = { subtask: new Map<string, ChecklistItem[]>(), blocker: new Map<string, ChecklistItem[]>() }
      for (const { taskId, kind, ...item } of all<ChecklistItem & { taskId: string; kind: ChecklistKind }>(
        `SELECT task_id AS taskId, kind, id, text, done_at AS doneAt FROM checklist_items
         WHERE deleted_at IS NULL ORDER BY position, id`,
      )) {
        checklists[kind].set(taskId, [...(checklists[kind].get(taskId) ?? []), item])
      }
      const meetings = new Map<string, MeetingTime>()
      for (const { taskId, ...time } of all<MeetingTime & { taskId: string }>(
        `SELECT e.task_id AS taskId, e.id AS entryId, e.started_at AS startedAt, e.ended_at AS endedAt
         FROM time_entries e JOIN tasks t ON t.id = e.task_id
         WHERE t.kind = 'meeting' AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL ORDER BY e.started_at DESC`,
      )) {
        meetings.set(taskId, time)
      }
      const tasks = all<Omit<Task, 'invoices' | 'repeat' | 'subtasks' | 'blockers' | 'meeting'> & { repeat: string | null }>(
        `SELECT t.id, t.kind, t.project_id AS projectId, t.title, t.notes, t.done_at AS doneAt, t.canceled_at AS canceledAt, t.start_date AS startDate, t.due_date AS dueDate, t.priority,
           CASE WHEN t.kind = 'meeting' THEN s.repeat_rule ELSE t.repeat_rule END AS repeat, s.end_date AS repeatUntil,
           CASE WHEN t.kind = 'meeting' THEN s.id ELSE t.series_id END AS seriesId, t.created_at AS createdAt,
           t.external_source AS source, t.external_url AS externalUrl,
           COALESCE((
             SELECT SUM(e.ended_at - e.started_at) FROM time_entries e
             WHERE e.task_id = t.id AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL AND ${counted}
           ), 0) AS trackedMs,
           (SELECT MIN(e.started_at) FROM time_entries e WHERE e.task_id = t.id AND e.deleted_at IS NULL AND ${counted}) AS trackedFrom,
           (SELECT MAX(COALESCE(e.ended_at, e.started_at)) FROM time_entries e WHERE e.task_id = t.id AND e.deleted_at IS NULL AND ${counted}) AS trackedTo
         FROM tasks t
         LEFT JOIN meeting_series s ON s.id = t.series_id AND t.kind = 'meeting' AND t.occurrence_date IS NOT NULL AND s.deleted_at IS NULL
         WHERE t.deleted_at IS NULL ORDER BY t.created_at DESC, t.id DESC`,
      ).map((t) => ({
        ...t,
        repeat: parseRepeat(t.repeat),
        meeting: meetings.get(t.id) ?? null,
        invoices: taskInvoices.get(t.id) ?? [],
        subtasks: checklists.subtask.get(t.id) ?? [],
        blockers: checklists.blocker.get(t.id) ?? [],
      }))
      const running = get<RunningEntry>(
        'SELECT id, task_id AS taskId, started_at AS startedAt FROM time_entries WHERE ended_at IS NULL AND deleted_at IS NULL',
      )
      const week = get<{ ms: number }>(
        `SELECT COALESCE(SUM(e.ended_at - e.started_at), 0) AS ms FROM time_entries e JOIN tasks t ON t.id = e.task_id
         WHERE t.deleted_at IS NULL AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL AND e.started_at >= ? AND ${counted}`,
        weekStart,
      )
      const invoices = all<InvoiceSummary>(
        `SELECT i.id, i.number, i.to_name AS toName, i.issue_date AS issueDate, i.due_date AS dueDate,
           COALESCE(SUM(ROUND(ii.quantity * ii.unit_price_micros / 10000.0) * 10000), 0) AS totalMicros,
           COUNT(ii.id) AS itemCount
         FROM invoices i LEFT JOIN invoice_items ii ON ii.invoice_id = i.id AND ii.deleted_at IS NULL
         WHERE i.deleted_at IS NULL GROUP BY i.id ORDER BY i.issue_date DESC, i.created_at DESC`,
      )
      const attachments = get<{ n: number }>(
        'SELECT COUNT(*) AS n FROM attachments a JOIN tasks t ON t.id = a.task_id WHERE a.deleted_at IS NULL AND t.deleted_at IS NULL',
      )
      return { projects, tasks, invoices, running, weekMs: week?.ms ?? 0, attachmentCount: attachments?.n ?? 0 }
    },

    createProject(input: ProjectInput): string {
      const p = validateProject(input)
      const id = uuidv7()
      const now = Date.now()
      run(
        `INSERT INTO projects (id, name, color, client, hourly_rate_cents, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id, p.name, p.color, p.client, p.hourlyRateCents, now, now,
      )
      return id
    },

    updateProject(id: string, input: ProjectInput): void {
      requireProject(id)
      const p = validateProject(input)
      run(
        'UPDATE projects SET name = ?, color = ?, client = ?, hourly_rate_cents = ?, updated_at = ? WHERE id = ?',
        p.name, p.color, p.client, p.hourlyRateCents, Date.now(), id,
      )
    },

    deleteProject(id: string): void {
      const now = Date.now()
      transaction(db, () => {
        run('UPDATE tasks SET project_id = NULL, updated_at = ? WHERE project_id = ?', now, id)
        run('UPDATE meeting_series SET project_id = NULL, updated_at = ? WHERE project_id = ?', now, id)
        run('UPDATE projects SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id)
      })
    },

    createTask(title: string, projectId: string | null): string {
      const text = requireText(title, 'Task title')
      if (projectId) requireProject(projectId)
      const id = uuidv7()
      const now = Date.now()
      run(
        'INSERT INTO tasks (id, project_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        id, projectId, text, now, now,
      )
      return id
    },

    createMeeting(input: MeetingInput): string {
      const text = requireText(input.title, 'Meeting title')
      if (input.projectId) requireProject(input.projectId)
      validateRange(input.startedAt, input.endedAt)
      const now = Date.now()
      const id = uuidv7(now)
      transaction(db, () => {
        run(
          `INSERT INTO tasks (id, kind, project_id, title, due_date, created_at, updated_at) VALUES (?, 'meeting', ?, ?, ?, ?, ?)`,
          id, input.projectId, text, localDate(input.startedAt), now, now,
        )
        run(
          'INSERT INTO time_entries (id, task_id, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          uuidv7(now), id, input.startedAt, input.endedAt, now, now,
        )
        if (input.repeat) startSeries(id, input.repeat, input.repeatUntil, now)
      })
      return id
    },

    extendMeetings(through: string | null = null): number {
      validateDate(through, 'Date')
      const now = Date.now()
      const limit = horizon(now)
      return transaction(db, () => extendSeries(through !== null && through > limit ? through : limit, now))
    },

    repeatMeeting(taskId: string, repeat: RepeatRule | null, until: string | null): void {
      if (requireTask(taskId) !== 'meeting') throw new Error('Only a meeting can repeat this way')
      const source = externalSource(taskId)
      if (source) throw new Error(`This meeting repeats in ${sourceName[source]}`)
      const now = Date.now()
      transaction(db, () => {
        endSeriesBefore(taskId, now)
        if (repeat) startSeries(taskId, repeat, until, now)
      })
    },

    updateTask(id: string, patch: TaskPatch): void {
      const kind = requireTask(id)
      if (kind === 'meeting') {
        if (patch.startDate !== undefined || patch.dueDate !== undefined) throw new Error("A meeting's date comes from its time")
        if (patch.repeat) throw new Error("A meeting can't repeat")
        const source = patch.title !== undefined ? externalSource(id) : null
        if (source) throw new Error(`This meeting's title comes from ${sourceName[source]}`)
      } else if (patch.canceled !== undefined) {
        throw new Error('Only a meeting can be canceled')
      }
      if (patch.done !== undefined && patch.canceled !== undefined) throw new Error("A meeting can't be done and canceled at once")
      const now = Date.now()
      const current = get<{ startDate: string | null; dueDate: string | null; doneAt: number | null; repeatRule: string | null }>(
        'SELECT start_date AS startDate, due_date AS dueDate, done_at AS doneAt, repeat_rule AS repeatRule FROM tasks WHERE id = ?',
        id,
      )!
      let startDate = current.startDate
      let dueDate = current.dueDate
      let rule: StoredRepeatRule | null = current.repeatRule ? JSON.parse(current.repeatRule) : null
      const sets: string[] = []
      const params: SQLInputValue[] = []
      if (patch.title !== undefined) {
        sets.push('title = ?')
        params.push(requireText(patch.title, 'Task title'))
      }
      if (patch.notes !== undefined) {
        sets.push('notes = ?')
        params.push(patch.notes)
      }
      if (patch.projectId !== undefined) {
        if (patch.projectId) requireProject(patch.projectId)
        sets.push('project_id = ?')
        params.push(patch.projectId)
      }
      if (patch.done !== undefined) {
        sets.push('done_at = ?', 'canceled_at = NULL')
        params.push(patch.done ? now : null)
      }
      if (patch.canceled !== undefined) {
        sets.push('done_at = ?', 'canceled_at = ?')
        params.push(patch.canceled ? now : null, patch.canceled ? now : null)
      }
      if (patch.priority !== undefined) {
        if (![0, 1, 2, 3].includes(patch.priority)) throw new Error('Invalid priority')
        sets.push('priority = ?')
        params.push(patch.priority)
      }
      if (patch.startDate !== undefined || patch.dueDate !== undefined) {
        if (patch.startDate !== undefined) startDate = validateDate(patch.startDate, 'Start date')
        if (patch.dueDate !== undefined) dueDate = validateDate(patch.dueDate, 'Due date')
        if (startDate !== null && dueDate === null) {
          if (patch.dueDate === null) [startDate, dueDate] = [null, startDate]
          else throw new Error('Set a due date before the start date')
        }
        if (startDate !== null && dueDate !== null && startDate > dueDate) throw new Error("Start date can't be after the due date")
        sets.push('start_date = ?', 'due_date = ?')
        params.push(startDate, dueDate)
      }
      if (patch.repeat !== undefined || (rule && dueDate !== current.dueDate)) {
        const next = patch.repeat !== undefined ? patch.repeat : rule
        if (next && dueDate === null && patch.repeat) throw new Error('Set a due date before repeating the task')
        rule = next && dueDate !== null ? storeRepeat(next, dueDate) : null
        sets.push('repeat_rule = ?')
        params.push(rule && JSON.stringify(rule))
        if (rule) sets.push('series_id = COALESCE(series_id, id)')
      }
      if (sets.length === 0) return
      transaction(db, () => {
        const series = kind === 'meeting' && (patch.title !== undefined || patch.projectId !== undefined) ? occurrence(id) : null
        if (series) {
          const fields: string[] = []
          const values: SQLInputValue[] = []
          if (patch.title !== undefined) {
            fields.push('title = ?')
            values.push(requireText(patch.title, 'Task title'))
          }
          if (patch.projectId !== undefined) {
            fields.push('project_id = ?')
            values.push(patch.projectId)
          }
          run(`UPDATE meeting_series SET ${fields.join(', ')}, updated_at = ? WHERE id = ?`, ...values, now, series.seriesId)
          run(
            `UPDATE tasks SET ${fields.join(', ')}, updated_at = ?
             WHERE series_id = ? AND occurrence_date > ? AND done_at IS NULL AND deleted_at IS NULL`,
            ...values, now, series.seriesId, series.occurrenceDate,
          )
        }
        if (patch.done) {
          run(
            'UPDATE time_entries SET ended_at = MAX(started_at, ?), updated_at = ? WHERE task_id = ? AND ended_at IS NULL AND deleted_at IS NULL',
            now, now, id,
          )
        }
        run(`UPDATE tasks SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, ...params, now, id)
        if (patch.done !== undefined || patch.canceled !== undefined || patch.title !== undefined) syncItems([id])
        if (patch.done && current.doneAt === null && rule && dueDate !== null) {
          const nextDue = nextOccurrence(rule, rule.from === 'due' ? dueDate : localDate(now))
          const nextStart = startDate && addDays(nextDue, -daysBetween(startDate, dueDate))
          const nextId = uuidv7()
          run(
            `INSERT INTO tasks (id, project_id, title, notes, start_date, due_date, priority, repeat_rule, series_id, created_at, updated_at)
             SELECT ?, project_id, title, notes, ?, ?, priority, repeat_rule, series_id, ?, ? FROM tasks WHERE id = ?`,
            nextId, nextStart, nextDue, now, now, id,
          )
          for (const { id: attachmentId } of all<{ id: string }>(
            'SELECT id FROM attachments WHERE task_id = ? AND deleted_at IS NULL ORDER BY created_at, id',
            id,
          )) {
            run(
              `INSERT INTO attachments (id, task_id, name, mime_type, size, sha256, created_at, updated_at)
               SELECT ?, ?, name, mime_type, size, sha256, created_at, ? FROM attachments WHERE id = ?`,
              uuidv7(), nextId, now, attachmentId,
            )
          }
          for (const { id: itemId } of all<{ id: string }>(
            `SELECT id FROM checklist_items WHERE task_id = ? AND kind = 'subtask' AND deleted_at IS NULL ORDER BY position, id`,
            id,
          )) {
            run(
              `INSERT INTO checklist_items (id, task_id, kind, text, position, created_at, updated_at)
               SELECT ?, ?, kind, text, position, ?, ? FROM checklist_items WHERE id = ?`,
              uuidv7(), nextId, now, now, itemId,
            )
          }
          run('UPDATE tasks SET repeat_rule = NULL WHERE id = ?', id)
        }
      })
    },

    deleteTask(id: string, following = false): void {
      const now = Date.now()
      transaction(db, () => {
        if (following) endSeriesBefore(id, now)
        softDeleteTask(id, now)
      })
    },

    addChecklistItem(taskId: string, kind: ChecklistKind, text: string): string {
      requireTask(taskId)
      if (kind !== 'subtask' && kind !== 'blocker') throw new Error('Invalid checklist')
      const value = requireText(text, kind === 'subtask' ? 'Subtask' : 'Blocker')
      const { position } = get<{ position: number }>(
        'SELECT COALESCE(MAX(position), 0) + 1 AS position FROM checklist_items WHERE task_id = ? AND kind = ? AND deleted_at IS NULL',
        taskId, kind,
      )!
      const id = uuidv7()
      const now = Date.now()
      run(
        'INSERT INTO checklist_items (id, task_id, kind, text, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, taskId, kind, value, position, now, now,
      )
      return id
    },

    updateChecklistItem(id: string, patch: ChecklistItemPatch): void {
      const item = get<{ kind: ChecklistKind }>('SELECT kind FROM checklist_items WHERE id = ? AND deleted_at IS NULL', id)
      if (!item) throw new Error('Item not found')
      const now = Date.now()
      const sets: string[] = []
      const params: SQLInputValue[] = []
      if (patch.text !== undefined) {
        sets.push('text = ?')
        params.push(requireText(patch.text, item.kind === 'subtask' ? 'Subtask' : 'Blocker'))
      }
      if (patch.done !== undefined) {
        sets.push('done_at = ?')
        params.push(patch.done ? now : null)
      }
      if (sets.length === 0) return
      run(`UPDATE checklist_items SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, ...params, now, id)
    },

    deleteChecklistItem(id: string): void {
      const now = Date.now()
      run('UPDATE checklist_items SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id)
    },

    startTimer(taskId: string): string {
      if (requireTask(taskId) === 'meeting') throw new Error("A meeting's time comes from its schedule")
      const now = Date.now()
      const id = uuidv7(now)
      transaction(db, () => {
        syncingItems(runningTaskIds(), () => stopRunning(now))
        run(
          'INSERT INTO time_entries (id, task_id, started_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          id, taskId, now, now, now,
        )
      })
      return id
    },

    stopTimer(): void {
      transaction(db, () => syncingItems(runningTaskIds(), () => stopRunning(Date.now())))
    },

    syncExternalMeetings(
      source: ExternalSource,
      calendarId: string,
      projectId: string | null,
      from: number,
      to: number,
      meetings: ExternalMeeting[],
    ): { added: number; updated: number; removed: number } {
      const now = Date.now()
      const result = { added: 0, updated: 0, removed: 0 }
      if (projectId && !get('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL', projectId)) projectId = null
      transaction(db, () => {
        for (const meeting of meetings) {
          if (!Number.isFinite(meeting.startedAt) || !(meeting.endedAt > meeting.startedAt)) continue
          const title = meeting.title.trim() || '(No title)'
          const existing = get<{ id: string; deletedAt: number | null; doneAt: number | null; title: string; entryId: string | null; startedAt: number; endedAt: number; url: string | null }>(
            `SELECT t.id, t.deleted_at AS deletedAt, t.done_at AS doneAt, t.title, t.external_url AS url,
               e.id AS entryId, e.started_at AS startedAt, e.ended_at AS endedAt
             FROM tasks t LEFT JOIN time_entries e ON e.task_id = t.id AND e.deleted_at IS NULL
             WHERE t.external_source = ? AND t.external_id = ?`,
            source, meeting.externalId,
          )
          if (!existing) {
            const id = uuidv7(now)
            run(
              `INSERT INTO tasks (id, kind, project_id, title, due_date, external_source, external_id, external_calendar, external_url, created_at, updated_at)
               VALUES (?, 'meeting', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              id, projectId, title, localDate(meeting.startedAt), source, meeting.externalId, calendarId, meeting.url, now, now,
            )
            run(
              'INSERT INTO time_entries (id, task_id, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
              uuidv7(now), id, meeting.startedAt, meeting.endedAt, now, now,
            )
            result.added++
            continue
          }
          if (existing.deletedAt !== null || existing.doneAt !== null) continue
          if (existing.title === title && existing.startedAt === meeting.startedAt && existing.endedAt === meeting.endedAt && existing.url === meeting.url) continue
          run(
            'UPDATE tasks SET title = ?, due_date = ?, external_url = ?, updated_at = ? WHERE id = ?',
            title, localDate(meeting.startedAt), meeting.url, now, existing.id,
          )
          if (existing.entryId) {
            run('UPDATE time_entries SET started_at = ?, ended_at = ?, updated_at = ? WHERE id = ?', meeting.startedAt, meeting.endedAt, now, existing.entryId)
          }
          result.updated++
        }
        const kept = new Set(meetings.map((m) => m.externalId))
        for (const { id, externalId } of all<{ id: string; externalId: string }>(
          `SELECT DISTINCT t.id, t.external_id AS externalId FROM tasks t JOIN time_entries e ON e.task_id = t.id AND e.deleted_at IS NULL
           WHERE t.external_source = ? AND t.external_calendar = ? AND t.deleted_at IS NULL AND t.done_at IS NULL
             AND e.started_at >= ? AND e.started_at < ?`,
          source, calendarId, from, to,
        )) {
          if (kept.has(externalId)) continue
          softDeleteTask(id, now)
          run('UPDATE tasks SET external_id = NULL WHERE id = ?', id)
          result.removed++
        }
      })
      return result
    },

    removeUpcomingExternalMeetings(source: ExternalSource, calendarId: string | null): void {
      const now = Date.now()
      transaction(db, () => {
        for (const { id } of all<{ id: string }>(
          `SELECT DISTINCT t.id FROM tasks t JOIN time_entries e ON e.task_id = t.id AND e.deleted_at IS NULL
           WHERE t.external_source = ? AND (? IS NULL OR t.external_calendar = ?) AND t.deleted_at IS NULL AND t.done_at IS NULL AND e.started_at > ?`,
          source, calendarId, calendarId, now,
        )) {
          softDeleteTask(id, now)
          run('UPDATE tasks SET external_id = NULL WHERE id = ?', id)
        }
      })
    },

    listEntries(taskId: string): TimeEntry[] {
      return all<TimeEntry>(
        `SELECT id, task_id AS taskId, started_at AS startedAt, ended_at AS endedAt FROM time_entries
         WHERE task_id = ? AND deleted_at IS NULL ORDER BY started_at DESC`,
        taskId,
      )
    },

    listEntriesBetween(from: number, to: number): TimeEntry[] {
      return all<TimeEntry>(
        `SELECT e.id, e.task_id AS taskId, e.started_at AS startedAt, e.ended_at AS endedAt FROM time_entries e
         JOIN tasks t ON t.id = e.task_id AND t.deleted_at IS NULL
         WHERE e.deleted_at IS NULL AND e.started_at < ? AND COALESCE(e.ended_at, ?) > ?
         ORDER BY e.started_at, e.id`,
        to, Date.now(), from,
      )
    },

    listMeetingsStarting(from: number, to: number, now: number): MeetingAlert[] {
      return all<MeetingAlert>(
        `SELECT t.id AS taskId, e.id AS entryId, t.title, p.name AS projectName, p.color AS projectColor,
                e.started_at AS startedAt, e.ended_at AS endedAt
         FROM time_entries e
         JOIN tasks t ON t.id = e.task_id AND t.deleted_at IS NULL AND t.kind = 'meeting' AND t.done_at IS NULL
         LEFT JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL
         WHERE e.deleted_at IS NULL AND e.started_at > ? AND e.started_at <= ? AND e.ended_at > ?
         ORDER BY e.started_at, e.id`,
        from, to, now,
      )
    },

    addEntry(taskId: string, startedAt: number, endedAt: number): string {
      if (requireTask(taskId) === 'meeting') throw new Error("A meeting's time comes from its schedule")
      validateRange(startedAt, endedAt)
      const now = Date.now()
      const id = uuidv7(now)
      transaction(db, () =>
        syncingItems([taskId], () =>
          run(
            'INSERT INTO time_entries (id, task_id, started_at, ended_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            id, taskId, startedAt, endedAt, now, now,
          ),
        ),
      )
      return id
    },

    updateEntry(id: string, startedAt: number, endedAt: number | null): void {
      const entry = entryTask(id)
      if (!entry) throw new Error('Time entry not found')
      const source = entry.kind === 'meeting' ? externalSource(entry.taskId) : null
      if (source) throw new Error(`This meeting's time comes from ${sourceName[source]}`)
      const now = Date.now()
      if (endedAt === null) {
        if (entry.endedAt !== null) throw new Error('Only the running entry can have no end')
        if (!Number.isFinite(startedAt) || startedAt > now) throw new Error("Start can't be in the future")
      } else {
        validateRange(startedAt, endedAt)
      }
      transaction(db, () =>
        syncingItems([entry.taskId], () => {
          run('UPDATE time_entries SET started_at = ?, ended_at = ?, updated_at = ? WHERE id = ?', startedAt, endedAt, now, id)
          if (entry.kind === 'meeting') run('UPDATE tasks SET due_date = ?, updated_at = ? WHERE id = ?', localDate(startedAt), now, entry.taskId)
        }),
      )
    },

    createInvoice(issueDate: string, dueDate: string | null): string {
      const id = uuidv7()
      const now = Date.now()
      const from = get<InvoiceSender>(
        `SELECT ${partyColumns('from')} FROM invoices WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
      )
      run(
        `INSERT INTO invoices (id, number, issue_date, due_date, from_name, from_email, from_address, from_phone, from_logo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, nextInvoiceNumber(), validateDate(issueDate, 'Issue date')!, validateDate(dueDate, 'Due date'),
        from?.name ?? '', from?.email ?? '', from?.address ?? '', from?.phone ?? '', from?.logo ?? '', now, now,
      )
      return id
    },

    listPastInvoiceParties(side: InvoiceSide, excludeInvoiceId: string): PastInvoiceParty[] {
      if (side !== 'from' && side !== 'to') throw new Error('Invalid side')
      const columns = partyFields(side).map((f) => `${side}_${f}`)
      return all<InvoiceParty & { logo?: string; invoiceNumber: string; issueDate: string; rank: number }>(
        `SELECT * FROM (
           SELECT ${partyColumns(side)}, number AS invoiceNumber, issue_date AS issueDate,
             ROW_NUMBER() OVER (PARTITION BY ${columns.join(', ')} ORDER BY issue_date DESC, created_at DESC) AS rank
           FROM invoices
           WHERE deleted_at IS NULL AND id != ? AND ${columns.join(' || ')} != ''
         ) WHERE rank = 1 ORDER BY issueDate DESC, invoiceNumber DESC`,
        excludeInvoiceId,
      ).map(({ invoiceNumber, issueDate, rank: _, ...party }) => ({ party, invoiceNumber, issueDate }))
    },

    getInvoice(id: string): { invoice: Invoice; items: InvoiceItem[] } {
      const row = get<Omit<Invoice, 'from' | 'to' | 'sends'>>(
        `SELECT id, number, po_number AS poNumber, issue_date AS issueDate, due_date AS dueDate, notes
         FROM invoices WHERE id = ? AND deleted_at IS NULL`,
        id,
      )
      if (!row) throw new Error('Invoice not found')
      const from = get<InvoiceSender>(`SELECT ${partyColumns('from')} FROM invoices WHERE id = ?`, id)!
      const to = get<InvoiceParty>(`SELECT ${partyColumns('to')} FROM invoices WHERE id = ?`, id)!
      const items = all<InvoiceItem>(
        `SELECT id, invoice_id AS invoiceId, task_id AS taskId, description, quantity, unit_price_micros AS unitPriceMicros
         FROM invoice_items WHERE invoice_id = ? AND deleted_at IS NULL ORDER BY position, id`,
        id,
      )
      const sends = all<InvoiceSend>(
        `SELECT provider, external_id AS externalId, created_at AS sentAt FROM invoice_sends
         WHERE invoice_id = ? AND deleted_at IS NULL ORDER BY created_at`,
        id,
      )
      return { invoice: { ...row, from, to, sends }, items }
    },

    recordInvoiceSend(invoiceId: string, provider: InvoiceProvider, externalId: string): void {
      requireInvoice(invoiceId)
      const now = Date.now()
      run(
        'INSERT INTO invoice_sends (id, invoice_id, provider, external_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        uuidv7(now), invoiceId, provider, externalId, now, now,
      )
    },

    updateInvoice(id: string, patch: InvoicePatch): void {
      requireInvoice(id)
      const sets: string[] = []
      const params: SQLInputValue[] = []
      if (patch.number !== undefined) {
        sets.push('number = ?')
        params.push(requireText(patch.number, 'Invoice number'))
      }
      if (patch.poNumber !== undefined) {
        sets.push('po_number = ?')
        params.push(patch.poNumber.trim())
      }
      for (const side of ['from', 'to'] as const) {
        for (const field of partyFields(side)) {
          const value = (patch[side] as Partial<InvoiceSender> | undefined)?.[field]
          if (value === undefined) continue
          if (field === 'logo' && value !== '' && !value.startsWith('data:image/')) throw new Error('Logo must be an image')
          sets.push(`${side}_${field} = ?`)
          params.push(field === 'logo' ? value : value.trim())
        }
      }
      if (patch.issueDate !== undefined) {
        sets.push('issue_date = ?')
        params.push(validateDate(patch.issueDate, 'Issue date') ?? requireText('', 'Issue date'))
      }
      if (patch.dueDate !== undefined) {
        sets.push('due_date = ?')
        params.push(validateDate(patch.dueDate, 'Due date'))
      }
      if (patch.notes !== undefined) {
        sets.push('notes = ?')
        params.push(patch.notes)
      }
      if (sets.length === 0) return
      run(`UPDATE invoices SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, ...params, Date.now(), id)
    },

    deleteInvoice(id: string): void {
      const now = Date.now()
      transaction(db, () => {
        run('UPDATE invoice_items SET deleted_at = ?, updated_at = ? WHERE invoice_id = ? AND deleted_at IS NULL', now, now, id)
        run('UPDATE invoice_sends SET deleted_at = ?, updated_at = ? WHERE invoice_id = ? AND deleted_at IS NULL', now, now, id)
        run('UPDATE invoices SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id)
      })
    },

    addTasksToInvoice(invoiceId: string, taskIds: string[]): void {
      requireInvoice(invoiceId)
      transaction(db, () => {
        for (const taskId of taskIds) {
          const task = get<{ title: string; kind: TaskKind; doneAt: number | null; canceledAt: number | null; rate: number | null }>(
            `SELECT t.title, t.kind, t.done_at AS doneAt, t.canceled_at AS canceledAt, p.hourly_rate_cents AS rate
             FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
             WHERE t.id = ? AND t.deleted_at IS NULL`,
            taskId,
          )
          if (!task) throw new Error('Task not found')
          if (task.canceledAt !== null) throw new Error(`"${task.title}" was canceled`)
          if (task.doneAt === null) throw new Error(task.kind === 'meeting' ? `"${task.title}" hasn't been marked as happened` : `"${task.title}" isn't completed`)
          const { description, quantity } = taskItem(taskId)!
          const now = Date.now()
          run(
            `INSERT INTO invoice_items (id, invoice_id, task_id, description, quantity, unit_price_micros, position, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            uuidv7(now), invoiceId, taskId, description, quantity, (task.rate ?? 0) * 10000,
            nextItemPosition(invoiceId), now, now,
          )
        }
      })
    },

    addInvoiceItem(invoiceId: string): string {
      requireInvoice(invoiceId)
      const now = Date.now()
      const id = uuidv7(now)
      run(
        'INSERT INTO invoice_items (id, invoice_id, quantity, position, created_at, updated_at) VALUES (?, ?, 1, ?, ?, ?)',
        id, invoiceId, nextItemPosition(invoiceId), now, now,
      )
      return id
    },

    updateInvoiceItem(id: string, patch: InvoiceItemPatch): void {
      const item = get<{ taskId: string | null }>('SELECT task_id AS taskId FROM invoice_items WHERE id = ? AND deleted_at IS NULL', id)
      if (!item) throw new Error('Line item not found')
      if (item.taskId !== null) throw new Error("A line item from a task can't be edited")
      const sets: string[] = []
      const params: SQLInputValue[] = []
      if (patch.description !== undefined) {
        sets.push('description = ?')
        params.push(patch.description)
      }
      if (patch.quantity !== undefined) {
        if (!Number.isFinite(patch.quantity)) throw new Error('Units must be a number')
        sets.push('quantity = ?')
        params.push(patch.quantity)
      }
      if (patch.unitPriceMicros !== undefined) {
        if (!Number.isSafeInteger(patch.unitPriceMicros)) throw new Error('Amount per unit must be a valid amount')
        sets.push('unit_price_micros = ?')
        params.push(patch.unitPriceMicros)
      }
      if (sets.length === 0) return
      run(`UPDATE invoice_items SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, ...params, Date.now(), id)
    },

    deleteInvoiceItem(id: string): void {
      const now = Date.now()
      run('UPDATE invoice_items SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id)
    },

    getRunning(): (RunningEntry & { title: string }) | null {
      return get<RunningEntry & { title: string }>(
        `SELECT e.id, e.task_id AS taskId, e.started_at AS startedAt, t.title FROM time_entries e
         JOIN tasks t ON t.id = e.task_id WHERE e.ended_at IS NULL AND e.deleted_at IS NULL`,
      )
    },

    stopEntryAt(id: string, at: number): void {
      const now = Date.now()
      transaction(db, () =>
        syncingItems(entryTaskIds(id), () => {
          const changed = run(
            `UPDATE time_entries SET ended_at = MIN(MAX(started_at, ?), ?), updated_at = ?
             WHERE id = ? AND ended_at IS NULL AND deleted_at IS NULL`,
            at, now, now, id,
          )
          if (changed.changes === 0) throw new Error('That timer is no longer running')
        }),
      )
    },

    splitEntry(id: string, at: number): void {
      const entry = get<{ taskId: string }>(
        'SELECT task_id AS taskId FROM time_entries WHERE id = ? AND ended_at IS NULL AND deleted_at IS NULL',
        id,
      )
      if (!entry) throw new Error('That timer is no longer running')
      const now = Date.now()
      transaction(db, () => {
        syncingItems([entry.taskId], () =>
          run('UPDATE time_entries SET ended_at = MIN(MAX(started_at, ?), ?), updated_at = ? WHERE id = ?', at, now, now, id),
        )
        run(
          'INSERT INTO time_entries (id, task_id, started_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          uuidv7(now), entry.taskId, now, now, now,
        )
      })
    },

    deleteEntry(id: string): void {
      if (entryTask(id)?.kind === 'meeting') throw new Error('A meeting needs its time. Delete the meeting instead.')
      const now = Date.now()
      transaction(db, () =>
        syncingItems(entryTaskIds(id), () =>
          run(
            'UPDATE time_entries SET ended_at = COALESCE(ended_at, MAX(started_at, ?)), deleted_at = ?, updated_at = ? WHERE id = ?',
            now, now, now, id,
          ),
        ),
      )
    },
  }
}
