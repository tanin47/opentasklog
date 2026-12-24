import { initialize, trackEvent } from '@aptabase/electron/main'
import type { Api } from './api'

declare const APTABASE_APP_KEY: string

type Props = Record<string, string | number | boolean>
type Event = [name: string, props?: Props] | null
export type Track = (event: string, props?: Props) => void
export type TrackedEvent = { event: string; props?: Props }

const minutes = (ms: number) => Math.round(ms / 60000)

export function startAnalytics(enabled: boolean): Track {
  if (!enabled || !APTABASE_APP_KEY) return () => {}
  void initialize(APTABASE_APP_KEY, { host: 'https://atb.superintendent.app' })
  return (event, props) => void trackEvent(event, props).catch(() => {})
}

const events: Record<string, (args: any[], result: any) => Event> = {
  createProject: ([input]) => ['project_created', { has_rate: input.hourlyRateCents !== null, has_client: !!input.client.trim() }],
  updateProject: () => ['project_updated'],
  deleteProject: () => ['project_deleted'],
  createTask: ([, projectId]) => ['task_created', { has_project: !!projectId }],
  createMeeting: ([input]) => [
    'meeting_created',
    { has_project: !!input.projectId, minutes: minutes(input.endedAt - input.startedAt), repeat: input.repeat?.freq ?? 'never' },
  ],
  repeatMeeting: ([, repeat]) => ['meeting_repeat_changed', { repeat: repeat?.freq ?? 'never' }],
  updateTask: ([, patch]) =>
    patch.done === true
      ? ['task_completed']
      : patch.done === false
        ? ['task_reopened']
        : patch.canceled === true
          ? ['meeting_canceled']
          : patch.canceled === false
            ? ['meeting_restored']
            : null,
  deleteTask: () => ['task_deleted'],
  startTimer: () => ['timer_started'],
  addEntry: ([, startedAt, endedAt]) => ['time_entry_added', { minutes: minutes(endedAt - startedAt) }],
  updateEntry: () => ['time_entry_edited'],
  deleteEntry: () => ['time_entry_deleted'],
  resolveAway: ([action]) => ['away_resolved', { action }],
  requestNotifications: () => ['notifications_requested'],
  setDockTimer: ([enabled]) => ['dock_timer_toggled', { enabled }],
  dismissNotifications: () => ['notifications_dismissed'],
  dismissMeetingAlerts: () => ['meeting_alert_dismissed'],
  openMeetingFromAlert: () => ['meeting_alert_opened'],
  setMeetingAlertMinutes: ([minutes]) => ['meeting_alert_changed', { minutes: minutes ?? 'off' }],
  createInvoice: () => ['invoice_created'],
  updateInvoice: ([, patch]) => (patch.from?.logo ? ['invoice_logo_added'] : null),
  deleteInvoice: () => ['invoice_deleted'],
  addTasksToInvoice: ([, taskIds]) => ['invoice_tasks_added', { count: taskIds.length }],
  addInvoiceItem: () => ['invoice_item_added'],
  exportInvoicePdf: (_, file) => (file ? ['invoice_pdf_downloaded'] : null),
  saveMercurySettings: ([input]) => ['integration_saved', { provider: 'mercury', sandbox: input.sandbox }],
  connectGoogleCalendar: () => ['integration_saved', { provider: 'google_calendar' }],
  disconnectGoogleCalendar: () => ['integration_removed', { provider: 'google_calendar' }],
  setGoogleCalendarEnabled: ([, enabled]) => ['google_calendar_toggled', { enabled }],
  chooseBackupFolder: (_, status) => (status ? ['backup_folder_chosen'] : null),
  turnOffBackups: () => ['backups_turned_off'],
  backUpNow: () => ['backup_written', { trigger: 'manual' }],
  restoreBackup: () => ['backup_restored'],
  exportData: (_, file) => (file ? ['data_exported'] : null),
  addAttachmentFiles: ([, files]) => ['attachment_added', { count: files.length, via: 'file' }],
  addAttachmentData: () => ['attachment_added', { count: 1, via: 'paste' }],
  deleteAttachment: () => ['attachment_deleted'],
  openAttachment: () => ['attachment_opened'],
}

const sendProvider = (method: string) => /^sendInvoiceTo(\w+)$/.exec(method)?.[1].toLowerCase()

export function trackHandlers<H extends object>(handlers: H, api: Pick<Api, 'getRunning' | 'listEntries'>, track: Track): H {
  const wrap = (method: string, fn: (...args: unknown[]) => unknown) => (...args: unknown[]) => {
    const running = api.getRunning()
    const provider = sendProvider(method)
    const succeeded = (result: unknown) => {
      const event = provider ? (['invoice_sent', { provider }] as Event) : events[method]?.(args, result)
      if (event) track(...event)
      if (running && api.getRunning()?.id !== running.id) {
        const entry = api.listEntries(running.taskId).find((e) => e.id === running.id)
        if (entry?.endedAt) track('timer_stopped', { minutes: minutes(entry.endedAt - entry.startedAt), via: method })
      }
      return result
    }
    const failed = (error: unknown) => {
      if (provider) track('invoice_send_failed', { provider })
      throw error
    }
    let result: unknown
    try {
      result = fn(...args)
    } catch (error) {
      failed(error)
    }
    return result instanceof Promise ? result.then(succeeded, failed) : succeeded(result)
  }
  return Object.fromEntries(
    Object.entries(handlers).map(([method, fn]) => [method, wrap(method, fn as (...args: unknown[]) => unknown)]),
  ) as H
}
