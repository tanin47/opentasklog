export interface Project {
  id: string
  name: string
  color: string
  client: string
  hourlyRateCents: number | null
  weekMs: number
}

export type TaskKind = 'task' | 'meeting'

export type ExternalSource = 'google'

export interface ExternalMeeting {
  externalId: string
  title: string
  startedAt: number
  endedAt: number
  url: string | null
}

export interface MeetingTime {
  entryId: string
  startedAt: number
  endedAt: number
}

export interface Task {
  id: string
  kind: TaskKind
  projectId: string | null
  title: string
  notes: string
  doneAt: number | null
  canceledAt: number | null
  meeting: MeetingTime | null
  startDate: string | null
  dueDate: string | null
  priority: Priority
  repeat: RepeatRule | null
  repeatUntil: string | null
  seriesId: string | null
  source: ExternalSource | null
  externalUrl: string | null
  invoices: TaskInvoice[]
  subtasks: ChecklistItem[]
  blockers: ChecklistItem[]
  createdAt: number
  trackedMs: number
  trackedFrom: number | null
  trackedTo: number | null
}

export type ChecklistKind = 'subtask' | 'blocker'

export interface MeetingInput {
  title: string
  projectId: string | null
  startedAt: number
  endedAt: number
  repeat: RepeatRule | null
  repeatUntil: string | null
}

export interface ChecklistItem {
  id: string
  text: string
  doneAt: number | null
}

export interface ChecklistItemPatch {
  text?: string
  done?: boolean
}

export type Priority = 0 | 1 | 2 | 3

export type RepeatFreq = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly'

export interface RepeatRule {
  freq: RepeatFreq
  interval: number
  from: 'due' | 'completion'
}

export interface TaskInvoice {
  id: string
  number: string
}

export interface TimeEntry {
  id: string
  taskId: string
  startedAt: number
  endedAt: number | null
}

export interface RunningEntry {
  id: string
  taskId: string
  startedAt: number
}

export interface InvoiceSummary {
  id: string
  number: string
  toName: string
  issueDate: string
  dueDate: string | null
  totalMicros: number
  itemCount: number
}

export interface InvoiceParty {
  name: string
  email: string
  address: string
  phone: string
}

export interface InvoiceSender extends InvoiceParty {
  logo: string
}

export type InvoiceSide = 'from' | 'to'

export interface PastInvoiceParty {
  party: InvoiceParty & { logo?: string }
  invoiceNumber: string
  issueDate: string
}

export interface Invoice {
  id: string
  number: string
  poNumber: string
  from: InvoiceSender
  to: InvoiceParty
  issueDate: string
  dueDate: string | null
  notes: string
  sends: InvoiceSend[]
}

export type InvoiceProvider = 'mercury'

export interface InvoiceSend {
  provider: InvoiceProvider
  externalId: string
  sentAt: number
}

export interface IntegrationSettings {
  mercury: { configured: boolean; keyHint: string; sandbox: boolean; accountId: string }
}

export interface GoogleCalendarChoice {
  id: string
  name: string
  enabled: boolean
  projectId: string | null
}

export interface GoogleCalendarStatus {
  available: boolean
  connected: boolean
  account: string
  calendars: GoogleCalendarChoice[]
  lastSyncedAt: number | null
  error: string | null
}

export interface BackupStatus {
  folder: string | null
  lastBackupAt: number | null
  count: number
  error: string | null
}

export interface BackupFile {
  name: string
  createdAt: number
}

export interface MercurySettingsInput {
  apiKey?: string
  sandbox: boolean
}

export interface MercuryAccount {
  id: string
  name: string
}

export interface MercurySendOptions {
  accountId: string
  sendEmail: boolean
  achDebitEnabled: boolean
}

export interface InvoiceItem {
  id: string
  invoiceId: string
  taskId: string | null
  description: string
  quantity: number
  unitPriceMicros: number
}

export interface InvoicePatch {
  number?: string
  poNumber?: string
  from?: Partial<InvoiceSender>
  to?: Partial<InvoiceParty>
  issueDate?: string
  dueDate?: string | null
  notes?: string
}

export interface InvoiceItemPatch {
  description?: string
  quantity?: number
  unitPriceMicros?: number
}

export interface AppData {
  projects: Project[]
  tasks: Task[]
  invoices: InvoiceSummary[]
  running: RunningEntry | null
  weekMs: number
  attachmentCount: number
}

export interface Attachment {
  id: string
  taskId: string
  name: string
  mimeType: string
  size: number
  createdAt: number
  missing: boolean
}

export interface AttachmentWithTask extends Attachment {
  taskTitle: string
  projectId: string | null
}

export interface AttachmentFileInput {
  path: string
  name: string
  mimeType: string
}

export interface AttachmentDataInput {
  name: string
  mimeType: string
  data: Uint8Array
}

export interface ProjectInput {
  name: string
  color: string
  client: string
  hourlyRateCents: number | null
}

export interface TaskPatch {
  title?: string
  notes?: string
  projectId?: string | null
  done?: boolean
  canceled?: boolean
  startDate?: string | null
  dueDate?: string | null
  priority?: Priority
  repeat?: RepeatRule | null
}

export interface MeetingAlert {
  taskId: string
  entryId: string
  title: string
  projectName: string | null
  projectColor: string | null
  startedAt: number
  endedAt: number
}

export type AwayReason = 'idle' | 'asleep' | 'locked'

export interface AwayPrompt {
  entryId: string
  taskTitle: string
  since: number
  until: number
  reason: AwayReason
}

export type AwayAction = 'keep' | 'discard' | 'stop'

export interface NotificationPermission {
  authorization: 'notDetermined' | 'denied' | 'authorized' | 'provisional'
  badge: 'notSupported' | 'disabled' | 'enabled'
  alert: 'notSupported' | 'disabled' | 'enabled'
}

export interface DockTimerStatus {
  enabled: boolean
  permission: NotificationPermission | null
}

export interface StartupError {
  message: string
  details: string
  dataFolder: string
}
