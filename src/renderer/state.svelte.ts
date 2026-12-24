import type {
  AwayAction,
  AwayPrompt,
  IntegrationSettings,
  InvoiceProvider,
  InvoiceItemPatch,
  InvoicePatch,
  InvoiceSummary,
  MercurySendOptions,
  MercurySettingsInput,
  NotificationPermission,
  Project,
  ProjectInput,
  ChecklistItemPatch,
  ChecklistKind,
  MeetingInput,
  RepeatRule,
  RunningEntry,
  Task,
  TaskPatch,
} from '../shared/types'
import { api } from './api'
import { startOfWeek, toDateInput } from './format'

export type View =
  | { kind: 'inbox' }
  | { kind: 'all' }
  | { kind: 'today' }
  | { kind: 'tomorrow' }
  | { kind: 'next7' }
  | { kind: 'project'; projectId: string }
  | { kind: 'invoices' }
  | { kind: 'invoice'; invoiceId: string }
  | { kind: 'files' }
  | { kind: 'timesheet' }
  | { kind: 'calendar' }

export const viewKey = (view: View): string =>
  view.kind === 'project' ? `project:${view.projectId}` : view.kind === 'invoice' ? `invoice:${view.invoiceId}` : view.kind

export const sameView = (a: View | null, b: View | null): boolean => !!a && !!b && viewKey(a) === viewKey(b)

export type DateViewKind = 'today' | 'tomorrow' | 'next7'

export const DATE_VIEWS: { kind: DateViewKind; label: string; icon: string }[] = [
  { kind: 'today', label: 'Today', icon: 'ph-sun' },
  { kind: 'tomorrow', label: 'Tomorrow', icon: 'ph-sun-horizon' },
  { kind: 'next7', label: 'Next 7 days', icon: 'ph-calendar-dots' },
]

const isDateView = (view: View): view is { kind: DateViewKind } => DATE_VIEWS.some((d) => d.kind === view.kind)

export function addDays(ms: number, days: number): string {
  const d = new Date(ms)
  return toDateInput(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime())
}

export function dateViewRange(kind: DateViewKind, now: number): { from: string; to: string } {
  if (kind === 'today') return { from: addDays(now, 0), to: addDays(now, 0) }
  if (kind === 'tomorrow') return { from: addDays(now, 1), to: addDays(now, 1) }
  return { from: addDays(now, 0), to: addDays(now, 6) }
}

function overlaps(task: Task, range: { from: string; to: string }): boolean {
  const start = task.startDate ?? task.dueDate
  const end = task.dueDate ?? task.startDate
  return !!start && !!end && start <= range.to && end >= range.from
}

function inDateView(task: Task, kind: DateViewKind, now: number): boolean {
  const range = dateViewRange(kind, now)
  if (kind === 'today' && !task.doneAt && task.dueDate && task.dueDate < range.from) return true
  return overlaps(task, range)
}

export type MeetingStatus = 'upcoming' | 'review' | 'happened' | 'canceled'

export function meetingStatus(task: Task, now: number): MeetingStatus | null {
  if (task.kind !== 'meeting') return null
  if (task.canceledAt !== null) return 'canceled'
  if (task.doneAt !== null) return 'happened'
  return task.meeting && task.meeting.endedAt <= now ? 'review' : 'upcoming'
}

const TABS_KEY = 'tabs'
const HISTORY_LIMIT = 100

type Location = { view: View; taskId: string | null }

function loadTabs(): { tabs: View[]; active: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(TABS_KEY) ?? '')
    if (Array.isArray(saved.tabs) && Number.isInteger(saved.active)) return saved
  } catch {}
  return { tabs: [{ kind: 'inbox' }], active: 0 }
}

export const errorMessage = (e: unknown): string =>
  e instanceof Error ? e.message.replace(/^Error invoking remote method '\w+': (Error: )?/, '') : String(e)

export const PROJECT_COLORS = [
  '#b387fa',
  '#5fb3f5',
  '#fd6f9c',
  '#3ec28f',
  '#f5c25f',
  '#f87272',
  '#7dd3c0',
  '#9fb9d0',
  '#fb923c',
  '#a3e635',
  '#818cf8',
  '#e879f9',
  '#22d3ee',
  '#c08457',
  '#fda4af',
  '#3b82f6',
  '#b5b86a',
  '#e4e4e7',
  '#14b8a6',
  '#be123c',
  '#7c3aed',
  '#0369a1',
  '#4d7c0f',
  '#db2777',
]

class AppState {
  projects = $state<Project[]>([])
  tasks = $state<Task[]>([])
  invoices = $state<InvoiceSummary[]>([])
  running = $state<RunningEntry | null>(null)
  completedWeekMs = $state(0)
  attachmentCount = $state(0)
  weekStart = $state(startOfWeek())
  tabs = $state<View[]>(loadTabs().tabs)
  activeTab = $state(loadTabs().active)
  selectedTaskId = $state<string | null>(null)
  now = $state(Date.now())
  version = $state(0)
  error = $state<string | null>(null)
  projectDialog = $state<{ project: Project | null } | null>(null)
  meetingDialog = $state<{ startedAt: number; endedAt: number } | null>(null)
  away = $state<AwayPrompt | null>(null)
  integrations = $state<IntegrationSettings | null>(null)
  settingsOpen = $state(false)
  aboutOpen = $state(false)
  settingsTab = $state<'general' | 'backup' | 'calendar' | 'invoicing' | 'appearance'>('general')
  setupRequired = $state<InvoiceProvider | null>(null)
  explainNotifications = $state<NotificationPermission | null>(null)
  sendingInvoice = $state<{ invoiceId: string; provider: InvoiceProvider } | null>(null)
  history = $state<Location[]>([])
  historyIndex = $state(-1)

  constructor() {
    window.opentasklog.onAway((prompt) => (this.away = prompt))
    window.opentasklog.onOpenTask((taskId) => void this.openTask(taskId))
    window.opentasklog.onDataChanged(() => void this.refresh())
    void api.getAway().then((prompt) => (this.away = prompt))
    void this.loadIntegrations()
    setInterval(() => {
      this.now = Date.now()
      if (startOfWeek(this.now) !== this.weekStart) void this.refresh()
    }, 1000)
  }

  get view(): View | null {
    return this.tabs[this.activeTab] ?? null
  }

  get selectedTask(): Task | null {
    return this.tasks.find((t) => t.id === this.selectedTaskId) ?? null
  }

  get runningTask(): Task | null {
    return this.tasks.find((t) => t.id === this.running?.taskId) ?? null
  }

  get viewProject(): Project | null {
    const view = this.view
    return view?.kind === 'project' ? this.project(view.projectId) : null
  }

  get viewTasks(): Task[] {
    const view = this.view
    if (!view) return []
    if (view.kind === 'inbox') return this.listedTasks.filter((t) => !t.projectId)
    if (view.kind === 'project') return this.listedTasks.filter((t) => t.projectId === view.projectId)
    if (view.kind === 'all') return this.listedTasks
    if (isDateView(view)) return this.dateViewTasks(view.kind)
    return []
  }

  get listedTasks(): Task[] {
    const next = new Map<string, Task>()
    for (const t of this.tasks) {
      if (!t.seriesId || meetingStatus(t, this.now) !== 'upcoming') continue
      const current = next.get(t.seriesId)
      if (!current || t.meeting!.startedAt < current.meeting!.startedAt) next.set(t.seriesId, t)
    }
    return this.tasks.filter((t) => !t.seriesId || meetingStatus(t, this.now) !== 'upcoming' || next.get(t.seriesId) === t)
  }

  dateViewTasks(kind: DateViewKind): Task[] {
    return this.tasks.filter((t) => inDateView(t, kind, this.now))
  }

  dateViewCount(kind: DateViewKind): number {
    return this.dateViewTasks(kind).filter((t) => !t.doneAt).length
  }

  invoice(id: string | null): InvoiceSummary | null {
    return this.invoices.find((i) => i.id === id) ?? null
  }

  isRunningIn(view: View): boolean {
    const task = this.runningTask
    if (!task) return false
    if (view.kind === 'project') return task.projectId === view.projectId
    if (view.kind === 'inbox') return !task.projectId
    if (view.kind === 'next7' && (inDateView(task, 'today', this.now) || inDateView(task, 'tomorrow', this.now))) return false
    if (isDateView(view)) return inDateView(task, view.kind, this.now)
    return false
  }

  get reviewCount(): number {
    return this.tasks.filter((t) => meetingStatus(t, this.now) === 'review').length
  }

  get inboxCount(): number {
    return this.listedTasks.filter((t) => !t.projectId && !t.doneAt).length
  }

  get runningMs(): number {
    return this.running ? Math.max(0, this.now - this.running.startedAt) : 0
  }

  get weekMs(): number {
    return this.completedWeekMs + this.runningWeekMs(null)
  }

  project(id: string | null): Project | null {
    return this.projects.find((p) => p.id === id) ?? null
  }

  taskMs(task: Task): number {
    return task.trackedMs + (this.running?.taskId === task.id ? this.runningMs : 0)
  }

  projectWeekMs(project: Project): number {
    return project.weekMs + this.runningWeekMs(project.id)
  }

  viewWeekMs(): number {
    const project = this.viewProject
    if (project) return this.projectWeekMs(project)
    return this.weekMs
  }

  private runningWeekMs(projectId: string | null): number {
    if (!this.running || this.running.startedAt < this.weekStart) return 0
    if (projectId !== null && this.runningTask?.projectId !== projectId) return 0
    return this.runningMs
  }

  async refresh() {
    this.weekStart = startOfWeek()
    const data = await api.getData(this.weekStart)
    this.projects = data.projects
    this.tasks = data.tasks
    this.invoices = data.invoices
    this.running = data.running
    this.completedWeekMs = data.weekMs
    this.attachmentCount = data.attachmentCount
    const tabs = this.tabs.filter((t) => this.exists(t))
    if (tabs.length !== this.tabs.length) {
      const active = this.view
      const index = tabs.findIndex((t) => sameView(t, active))
      this.setTabs(tabs, index >= 0 ? index : Math.min(this.activeTab, tabs.length - 1))
    }
    if (this.selectedTaskId && !this.selectedTask) this.selectedTaskId = null
    this.version++
  }

  private exists(view: View): boolean {
    if (view.kind === 'project') return !!this.project(view.projectId)
    if (view.kind === 'invoice') return !!this.invoice(view.invoiceId)
    return true
  }

  recordLocation(view: View | null, taskId: string | null) {
    if (!view) return
    const location = { view: $state.snapshot(view), taskId }
    const current = this.history[this.historyIndex]
    if (current && sameView(current.view, view)) {
      if (current.taskId !== taskId) this.history[this.historyIndex] = location
      return
    }
    this.history = [...this.history.slice(0, this.historyIndex + 1), location].slice(-HISTORY_LIMIT)
    this.historyIndex = this.history.length - 1
  }

  private historyTarget(step: number): number {
    for (let i = this.historyIndex + step; i >= 0 && i < this.history.length; i += step) {
      const { view } = this.history[i]
      if (this.exists(view) && !sameView(view, this.view)) return i
    }
    return -1
  }

  get canGoBack(): boolean {
    return this.historyTarget(-1) >= 0
  }

  get canGoForward(): boolean {
    return this.historyTarget(1) >= 0
  }

  goBack() {
    this.go(-1)
  }

  goForward() {
    this.go(1)
  }

  private go(step: number) {
    const index = this.historyTarget(step)
    if (index < 0) return
    const { view, taskId } = this.history[index]
    this.historyIndex = index
    this.show(view)
    this.selectedTaskId = taskId && this.tasks.some((t) => t.id === taskId) ? taskId : null
  }

  private async mutate<T>(fn: () => Promise<T>): Promise<T | undefined> {
    try {
      const result = await fn()
      this.error = null
      return result
    } catch (e) {
      this.error = errorMessage(e)
      return undefined
    } finally {
      await this.refresh()
    }
  }

  show(view: View) {
    const index = this.tabs.findIndex((t) => sameView(t, view))
    if (index >= 0) {
      this.activate(index)
      return
    }
    const at = Math.min(this.activeTab + 1, this.tabs.length)
    this.setTabs([...this.tabs.slice(0, at), view, ...this.tabs.slice(at)], at)
    this.selectedTaskId = null
  }

  activate(index: number) {
    if (index === this.activeTab) return
    this.setTabs(this.tabs, index)
    this.selectedTaskId = null
  }

  closeTab(index: number) {
    const tabs = this.tabs.filter((_, i) => i !== index)
    if (index === this.activeTab) {
      this.selectedTaskId = null
      this.setTabs(tabs, Math.min(index, tabs.length - 1))
    } else {
      this.setTabs(tabs, index < this.activeTab ? this.activeTab - 1 : this.activeTab)
    }
  }

  closeOtherTabs(index: number) {
    const tab = this.tabs[index]
    if (!tab) return
    if (index !== this.activeTab) this.selectedTaskId = null
    this.setTabs([tab], 0)
  }

  closeAllTabs() {
    this.selectedTaskId = null
    this.setTabs([], 0)
  }

  private setTabs(tabs: View[], active: number) {
    this.tabs = tabs
    this.activeTab = Math.max(0, active)
    try {
      localStorage.setItem(TABS_KEY, JSON.stringify({ tabs, active: this.activeTab }))
    } catch {}
  }

  async openTask(taskId: string) {
    this.show({ kind: 'calendar' })
    await this.refresh()
    this.selectedTaskId = taskId
  }

  select(task: Task | null) {
    this.selectedTaskId = task?.id ?? null
  }

  async createProject(input: ProjectInput) {
    const id = await this.mutate(() => api.createProject(input))
    if (id) this.show({ kind: 'project', projectId: id })
  }

  updateProject(id: string, input: ProjectInput) {
    return this.mutate(() => api.updateProject(id, input))
  }

  deleteProject(id: string) {
    return this.mutate(() => api.deleteProject(id))
  }

  createTask(title: string) {
    const view = this.view
    const projectId = view?.kind === 'project' ? view.projectId : null
    const dueDate = view && isDateView(view) ? dateViewRange(view.kind, this.now).from : null
    return this.mutate(async () => {
      const id = await api.createTask(title, projectId)
      if (dueDate) await api.updateTask(id, { dueDate })
      return id
    })
  }

  async createMeeting(input: MeetingInput) {
    const id = await this.mutate(() => api.createMeeting($state.snapshot(input)))
    if (id) this.selectedTaskId = id
    return id
  }

  updateTask(id: string, patch: TaskPatch) {
    return this.mutate(() => api.updateTask(id, patch))
  }

  deleteTask(id: string, following = false) {
    return this.mutate(() => api.deleteTask(id, following))
  }

  repeatMeeting(id: string, repeat: RepeatRule | null, until: string | null) {
    return this.mutate(() => api.repeatMeeting(id, $state.snapshot(repeat), until))
  }

  async extendMeetings(through: string) {
    if (await api.extendMeetings(through)) await this.refresh()
  }

  addChecklistItem(taskId: string, kind: ChecklistKind, text: string) {
    return this.mutate(() => api.addChecklistItem(taskId, kind, text))
  }

  updateChecklistItem(id: string, patch: ChecklistItemPatch) {
    return this.mutate(() => api.updateChecklistItem(id, patch))
  }

  deleteChecklistItem(id: string) {
    return this.mutate(() => api.deleteChecklistItem(id))
  }

  async startTimer(taskId: string) {
    const id = await this.mutate(() => api.startTimer(taskId))
    if (id) this.explainNotifications = await api.getNotificationsPrompt()
    return id
  }

  dismissNotifications() {
    this.explainNotifications = null
    return this.mutate(() => api.dismissNotifications())
  }

  openNotificationSettings() {
    return this.mutate(() => api.openNotificationSettings())
  }

  stopTimer() {
    return this.mutate(() => api.stopTimer())
  }

  addEntry(taskId: string, startedAt: number, endedAt: number) {
    return this.mutate(() => api.addEntry(taskId, startedAt, endedAt))
  }

  updateEntry(id: string, startedAt: number, endedAt: number | null) {
    return this.mutate(() => api.updateEntry(id, startedAt, endedAt))
  }

  async resolveAway(action: AwayAction) {
    this.away = null
    await this.mutate(() => api.resolveAway(action))
  }

  async createInvoice() {
    const today = new Date()
    const due = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30)
    const id = await this.mutate(() => api.createInvoice(toDateInput(today.getTime()), toDateInput(due.getTime())))
    if (id) this.show({ kind: 'invoice', invoiceId: id })
  }

  updateInvoice(id: string, patch: InvoicePatch) {
    return this.mutate(() => api.updateInvoice(id, patch))
  }

  exportInvoicePdf(id: string) {
    return this.mutate(() => api.exportInvoicePdf(id))
  }

  async loadIntegrations() {
    this.integrations = await api.getIntegrationSettings()
  }

  async saveMercurySettings(input: MercurySettingsInput) {
    await this.mutate(() => api.saveMercurySettings(input))
    await this.loadIntegrations()
  }

  async sendInvoiceTo(invoiceId: string, provider: InvoiceProvider) {
    await this.loadIntegrations()
    if (provider === 'mercury' && !this.integrations?.mercury.configured) {
      this.setupRequired = provider
      return
    }
    this.sendingInvoice = { invoiceId, provider }
  }

  async sendInvoiceToMercury(invoiceId: string, options: MercurySendOptions): Promise<boolean> {
    const result = await this.mutate(async () => {
      await api.sendInvoiceToMercury(invoiceId, options)
      return true
    })
    await this.loadIntegrations()
    return result === true
  }

  deleteInvoice(id: string) {
    return this.mutate(() => api.deleteInvoice(id))
  }

  addTasksToInvoice(invoiceId: string, taskIds: string[]) {
    return this.mutate(() => api.addTasksToInvoice(invoiceId, taskIds))
  }

  addInvoiceItem(invoiceId: string) {
    return this.mutate(() => api.addInvoiceItem(invoiceId))
  }

  updateInvoiceItem(id: string, patch: InvoiceItemPatch) {
    return this.mutate(() => api.updateInvoiceItem(id, patch))
  }

  deleteInvoiceItem(id: string) {
    return this.mutate(() => api.deleteInvoiceItem(id))
  }

  deleteEntry(id: string) {
    return this.mutate(() => api.deleteEntry(id))
  }

  attachFiles(taskId: string, files: File[]) {
    return this.mutate(async () => {
      const located = files.map((file) => ({ file, path: window.opentasklog.pathForFile(file) }))
      const onDisk = located.filter((f) => f.path).map(({ file, path }) => ({ path, name: file.name, mimeType: file.type }))
      if (onDisk.length) await api.addAttachmentFiles(taskId, onDisk)
      for (const { file } of located.filter((f) => !f.path)) {
        const data = new Uint8Array(await file.arrayBuffer())
        await api.addAttachmentData(taskId, { name: file.name || 'Pasted file', mimeType: file.type, data })
      }
    })
  }

  deleteAttachment(id: string) {
    return this.mutate(() => api.deleteAttachment(id))
  }

  openAttachment(id: string) {
    return this.mutate(() => api.openAttachment(id))
  }

  saveAttachmentAs(id: string) {
    return this.mutate(() => api.saveAttachmentAs(id))
  }
}

export const app = new AppState()
