import type { ExternalMeeting, GoogleCalendarChoice, GoogleCalendarStatus } from '../shared/types'
import { MEETING_HORIZON_DAYS, type Api } from './api'
import { createGoogleCalendar, GoogleAuthError, revokeGoogleToken, signInWithGoogle, type GoogleClient, type GoogleEvent } from './google'
import type { SettingsStore } from './integrations'

export const GOOGLE_SYNC_INTERVAL_MS = 5 * 60 * 1000
const PAST_DAYS = 7
const DAY_MS = 86400000

export interface GoogleSyncHost {
  openExternal(url: string): void
  onSignedIn(): void
  onChanged(): void
}

export type GoogleCalendarHandlers = ReturnType<typeof createGoogleSync>['handlers']

export function toExternalMeeting(event: GoogleEvent): ExternalMeeting | null {
  if (event.status === 'cancelled' || !event.start?.dateTime || !event.end?.dateTime) return null
  if (event.attendees?.some((a) => a.self && a.responseStatus === 'declined')) return null
  return {
    externalId: event.id,
    title: event.summary ?? '',
    startedAt: Date.parse(event.start.dateTime),
    endedAt: Date.parse(event.end.dateTime),
    url: event.htmlLink ?? null,
  }
}

export function createGoogleSync(
  api: Pick<Api, 'syncExternalMeetings' | 'removeUpcomingExternalMeetings'>,
  store: SettingsStore,
  client: GoogleClient | null,
  fetchFn: typeof fetch,
  host: GoogleSyncHost,
) {
  let calendar: { token: string; api: ReturnType<typeof createGoogleCalendar> } | null = null
  let running: Promise<void> | null = null

  const settings = () => store.read().google ?? {}
  const save = (google: NonNullable<ReturnType<SettingsStore['read']>['google']> | undefined) => store.write({ ...store.read(), google })

  const connection = () => {
    const { refreshToken } = settings()
    if (!client || !refreshToken) return null
    if (calendar?.token !== refreshToken) calendar = { token: refreshToken, api: createGoogleCalendar(client, fetchFn, refreshToken) }
    return calendar.api
  }

  const status = (): GoogleCalendarStatus => {
    const google = settings()
    return {
      available: !!client,
      connected: !!google.refreshToken,
      account: google.account ?? '',
      calendars: google.calendars ?? [],
      lastSyncedAt: google.lastSyncedAt ?? null,
      error: google.error ?? null,
    }
  }

  const syncOnce = async () => {
    const google = connection()
    if (!google) return
    const now = Date.now()
    const from = now - PAST_DAYS * DAY_MS
    const to = now + (MEETING_HORIZON_DAYS + 1) * DAY_MS
    let changed = false
    try {
      for (const choice of settings().calendars ?? []) {
        if (!choice.enabled) continue
        const events = await google.listEvents(choice.id, from, to)
        const meetings = events.map(toExternalMeeting).filter((m): m is ExternalMeeting => m !== null)
        const result = api.syncExternalMeetings('google', choice.id, choice.projectId, from, to, meetings)
        changed ||= result.added + result.updated + result.removed > 0
      }
      save({ ...settings(), lastSyncedAt: Date.now(), error: undefined })
    } catch (e) {
      save({ ...settings(), error: e instanceof GoogleAuthError ? e.message : e instanceof Error ? e.message : String(e) })
      if (!(e instanceof GoogleAuthError)) console.error('Google Calendar sync failed', e)
    } finally {
      if (changed) host.onChanged()
    }
  }

  const sync = () => {
    running ??= syncOnce().finally(() => (running = null))
    return running
  }

  const updateCalendars = async (fn: (calendars: GoogleCalendarChoice[]) => GoogleCalendarChoice[]) => {
    save({ ...settings(), calendars: fn(settings().calendars ?? []) })
    await sync()
    return status()
  }

  return {
    sync,
    handlers: {
      getGoogleCalendar: status,

      async connectGoogleCalendar(): Promise<GoogleCalendarStatus> {
        if (!client) throw new Error("This build of OpenTasklog can't connect to Google Calendar")
        const tokens = await signInWithGoogle(client, fetchFn, host.openExternal)
        host.onSignedIn()
        const previous = settings()
        const google = createGoogleCalendar(client, fetchFn, tokens.refreshToken)
        const entries = await google.listCalendars()
        const primary = entries.find((c) => c.primary)
        const known = new Map((previous.calendars ?? []).map((c) => [c.id, c]))
        save({
          refreshToken: tokens.refreshToken,
          account: primary?.id ?? '',
          calendars: entries.map((c) => ({
            id: c.id,
            name: c.primary ? 'Primary' : c.summary,
            enabled: known.get(c.id)?.enabled ?? !!c.primary,
            projectId: known.get(c.id)?.projectId ?? null,
          })),
        })
        await sync()
        return status()
      },

      async disconnectGoogleCalendar(): Promise<GoogleCalendarStatus> {
        const { refreshToken } = settings()
        if (refreshToken) await revokeGoogleToken(fetchFn, refreshToken)
        api.removeUpcomingExternalMeetings('google', null)
        save(undefined)
        calendar = null
        host.onChanged()
        return status()
      },

      setGoogleCalendarEnabled(calendarId: string, enabled: boolean): Promise<GoogleCalendarStatus> {
        if (!enabled) {
          api.removeUpcomingExternalMeetings('google', calendarId)
          host.onChanged()
        }
        return updateCalendars((calendars) => calendars.map((c) => (c.id === calendarId ? { ...c, enabled } : c)))
      },

      setGoogleCalendarProject(calendarId: string, projectId: string | null): Promise<GoogleCalendarStatus> {
        return updateCalendars((calendars) => calendars.map((c) => (c.id === calendarId ? { ...c, projectId } : c)))
      },

      async syncGoogleCalendar(): Promise<GoogleCalendarStatus> {
        await sync()
        return status()
      },
    },
  }
}
