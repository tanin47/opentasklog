import type { AwayAction, AwayPrompt, AwayReason, DockTimerStatus, NotificationPermission } from '../shared/types'
import type { Api } from './api'
import type { AttachmentHandlers } from './attachments'
import type { BackupHandlers } from './backup'
import type { Integrations } from './integrations'
import type { GoogleCalendarHandlers } from './googleSync'
import type { MeetingAlertHandlers } from './meetingAlerts'

export const AWAY_THRESHOLD_MS = 10 * 60 * 1000
export const REMINDER_INTERVAL_MS = 4 * 60 * 60 * 1000

export interface MonitorHost {
  setBadge(text: string): void
  notify(title: string, body: string): void
  sendAway(prompt: AwayPrompt | null): void
  isFocused(): boolean
}

export function formatAway(ms: number): string {
  const m = Math.round(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`
}

function formatBadge(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

export type Monitor = ReturnType<typeof createMonitor>

export type Handlers = Omit<Api, 'recordInvoiceSend' | 'syncExternalMeetings' | 'removeUpcomingExternalMeetings'> &
  Integrations &
  GoogleCalendarHandlers &
  BackupHandlers &
  AttachmentHandlers &
  Pick<Monitor, 'getAway' | 'resolveAway'> &
  NotificationHandlers &
  MeetingAlertHandlers & { exportInvoicePdf(invoiceId: string): Promise<string | null> }

export interface NotificationHandlers {
  getDockTimer(): Promise<DockTimerStatus>
  setDockTimer(enabled: boolean): Promise<DockTimerStatus>
  requestNotifications(): Promise<DockTimerStatus>
  getNotificationsPrompt(): Promise<NotificationPermission | null>
  dismissNotifications(): void
  openNotificationSettings(): Promise<void>
}

export function createMonitor(api: Api, host: MonitorHost) {
  let away: { entryId: string; since: number; reason: AwayReason } | null = null
  let prompt: AwayPrompt | null = null
  let reminded: { entryId: string; count: number } | null = null
  let runningStartedAt: number | null = null
  let badge = ''
  let badgeEnabled = true

  const monitor = {
    updateBadge(now: number = Date.now()) {
      const text = !badgeEnabled || runningStartedAt === null ? '' : formatBadge(now - runningStartedAt)
      if (text === badge) return
      badge = text
      host.setBadge(text)
    },

    setBadgeEnabled(enabled: boolean) {
      badgeEnabled = enabled
      monitor.updateBadge()
    },

    tick(now: number = Date.now()) {
      const running = api.getRunning()
      runningStartedAt = running?.startedAt ?? null
      monitor.updateBadge(now)
      if (!running) {
        away = null
        return
      }
      if (reminded?.entryId !== running.id) reminded = { entryId: running.id, count: 0 }
      const due = Math.floor((now - running.startedAt) / REMINDER_INTERVAL_MS)
      if (due > reminded.count) {
        reminded.count = due
        host.notify('Timer still running', `"${running.title}" has been running for ${formatAway(now - running.startedAt)}.`)
      }
    },

    checkIdle(idleSeconds: number, now: number = Date.now()) {
      const idleMs = idleSeconds * 1000
      if (idleMs >= AWAY_THRESHOLD_MS) monitor.markAway(now - idleMs, 'idle')
      else if (away?.reason === 'idle' && idleSeconds < 30) monitor.markBack(now - idleMs)
    },

    markAway(since: number, reason: AwayReason) {
      const running = api.getRunning()
      if (!running) return
      if (away && away.entryId === running.id && away.since <= since) return
      away = { entryId: running.id, since, reason }
    },

    markBack(at: number = Date.now()) {
      const current = away
      away = null
      if (!current) return
      const running = api.getRunning()
      if (!running || running.id !== current.entryId) return
      const since = Math.max(current.since, running.startedAt)
      if (at - since < AWAY_THRESHOLD_MS) return
      if (prompt?.entryId === running.id) {
        prompt = { ...prompt, since: Math.min(prompt.since, since), until: at }
      } else {
        prompt = { entryId: running.id, taskTitle: running.title, since, until: at, reason: current.reason }
      }
      host.sendAway(prompt)
      if (!host.isFocused()) {
        host.notify('Welcome back', `You were away for ${formatAway(at - since)} while timing "${running.title}". Keep or discard that time?`)
      }
    },

    getAway(): AwayPrompt | null {
      return prompt
    },

    resolveAway(action: AwayAction) {
      const current = prompt
      prompt = null
      host.sendAway(null)
      if (!current || action === 'keep') return
      if (action === 'stop') api.stopEntryAt(current.entryId, current.since)
      else api.splitEntry(current.entryId, current.since)
      monitor.tick()
    },

    reset() {
      away = null
      prompt = null
      reminded = null
      host.sendAway(null)
      monitor.tick()
    },
  }
  return monitor
}
