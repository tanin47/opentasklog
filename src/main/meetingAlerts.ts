import type { MeetingAlert } from '../shared/types'
import type { Api } from './api'

export const DEFAULT_ALERT_MINUTES = 1
export const ALERT_MINUTE_OPTIONS = [0, 1, 2, 5, 10]
export const LATE_ALERT_MS = 5 * 60 * 1000

export interface MeetingAlertHost {
  update(alerts: MeetingAlert[]): void
  notify(alert: MeetingAlert): void
}

export interface MeetingAlertHandlers {
  getMeetingAlerts(): MeetingAlert[]
  dismissMeetingAlerts(): void
  openMeetingFromAlert(taskId: string): void
  getMeetingAlertMinutes(): number | null
  setMeetingAlertMinutes(minutes: number | null): number | null
}

export type MeetingAlerts = ReturnType<typeof createMeetingAlerts>

export function createMeetingAlerts(api: Pick<Api, 'listMeetingsStarting'>, host: MeetingAlertHost, minutesBefore: () => number | null) {
  let shown: MeetingAlert[] = []
  const dismissed = new Set<string>()
  const notified = new Set<string>()
  const key = (alert: MeetingAlert) => `${alert.entryId}:${alert.startedAt}`

  const show = (alerts: MeetingAlert[]) => {
    if (JSON.stringify(alerts) === JSON.stringify(shown)) return
    shown = alerts
    host.update(alerts)
  }

  const alerts = {
    tick(now: number = Date.now()) {
      const minutes = minutesBefore()
      if (minutes === null) return show([])
      const due = api.listMeetingsStarting(now - LATE_ALERT_MS, now + minutes * 60 * 1000, now)
      const current = due.filter((alert) => !dismissed.has(key(alert)))
      show(current)
      for (const alert of current) {
        if (notified.has(key(alert))) continue
        notified.add(key(alert))
        host.notify(alert)
      }
    },

    get(): MeetingAlert[] {
      return shown
    },

    dismiss() {
      for (const alert of shown) dismissed.add(key(alert))
      show([])
    },

    reset() {
      dismissed.clear()
      notified.clear()
      show([])
    },
  }
  return alerts
}
