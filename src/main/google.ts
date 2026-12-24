import { createHash, randomBytes } from 'node:crypto'
import * as http from 'node:http'
import type { AddressInfo } from 'node:net'

export const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
export const CALENDAR_URL = 'https://www.googleapis.com/calendar/v3'
const SCOPES = ['https://www.googleapis.com/auth/calendar.readonly']
const SIGN_IN_TIMEOUT_MS = 5 * 60 * 1000

export interface GoogleClient {
  clientId: string
  clientSecret: string
}

export interface GoogleCalendarEntry {
  id: string
  summary: string
  primary?: boolean
  accessRole?: string
}

export interface GoogleEvent {
  id: string
  status?: string
  summary?: string
  htmlLink?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
}

export class GoogleAuthError extends Error {}

const base64url = (buffer: Buffer) => buffer.toString('base64url')

const page = (message: string) =>
  `<!doctype html><meta charset="utf-8"><title>OpenTasklog</title><body style="font-family:system-ui;padding:3rem;text-align:center">${message}</body>`

export function signInWithGoogle(client: GoogleClient, fetchFn: typeof fetch, openExternal: (url: string) => void): Promise<{ refreshToken: string; accessToken: string; expiresAt: number }> {
  const verifier = base64url(randomBytes(32))
  const state = base64url(randomBytes(16))
  return new Promise((resolve, reject) => {
    let redirectUri = ''
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', redirectUri)
      if (url.pathname !== '/') {
        res.writeHead(404).end()
        return
      }
      const finish = (status: number, message: string, error?: Error) => {
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(message))
        clearTimeout(timer)
        server.close()
        if (error) reject(error)
      }
      if (url.searchParams.get('state') !== state) return finish(400, 'This sign-in link has expired. Try connecting again from OpenTasklog.', new Error('Google sign-in failed. Try again.'))
      const code = url.searchParams.get('code')
      if (!code) return finish(400, "OpenTasklog wasn't given access to your calendar. You can close this window.", new Error('Google sign-in was canceled'))
      try {
        const tokens = await requestToken(fetchFn, {
          code,
          client_id: client.clientId,
          client_secret: client.clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          code_verifier: verifier,
        })
        if (!tokens.refresh_token) throw new Error("Google didn't return a refresh token. Try connecting again.")
        finish(200, 'OpenTasklog is connected to Google Calendar. You can close this window.')
        resolve({ refreshToken: tokens.refresh_token, accessToken: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 })
      } catch (e) {
        finish(500, "OpenTasklog couldn't finish connecting. You can close this window and try again.", e as Error)
      }
    })
    const timer = setTimeout(() => {
      server.close()
      reject(new Error('Google sign-in timed out. Try again.'))
    }, SIGN_IN_TIMEOUT_MS)
    server.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    server.listen(0, '127.0.0.1', () => {
      redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      const params = new URLSearchParams({
        client_id: client.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: SCOPES.join(' '),
        access_type: 'offline',
        prompt: 'consent',
        code_challenge: base64url(createHash('sha256').update(verifier).digest()),
        code_challenge_method: 'S256',
        state,
      })
      openExternal(`${AUTH_URL}?${params}`)
    })
  })
}

async function requestToken(fetchFn: typeof fetch, body: Record<string, string>) {
  let response: Response
  try {
    response = await fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    })
  } catch {
    throw new Error("Couldn't reach Google. Check your internet connection.")
  }
  const json = (await response.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }
  if (json.error === 'invalid_grant') throw new GoogleAuthError('Google Calendar access was revoked or expired. Connect again in Settings.')
  if (!response.ok || !json.access_token) throw new Error(`Google returned an error (${response.status})${json.error ? `: ${json.error}` : ''}`)
  return json as { access_token: string; refresh_token?: string; expires_in: number }
}

export function createGoogleCalendar(client: GoogleClient, fetchFn: typeof fetch, refreshToken: string) {
  let access: { token: string; expiresAt: number } | null = null

  const token = async () => {
    if (access && access.expiresAt - 60_000 > Date.now()) return access.token
    const tokens = await requestToken(fetchFn, {
      refresh_token: refreshToken,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      grant_type: 'refresh_token',
    })
    access = { token: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 }
    return access.token
  }

  const get = async <T>(path: string, params: Record<string, string> = {}): Promise<T> => {
    let response: Response
    try {
      response = await fetchFn(`${CALENDAR_URL}${path}?${new URLSearchParams(params)}`, {
        headers: { Authorization: `Bearer ${await token()}`, Accept: 'application/json' },
      })
    } catch (e) {
      if (e instanceof GoogleAuthError) throw e
      throw new Error("Couldn't reach Google. Check your internet connection.")
    }
    const json = (await response.json().catch(() => null)) as T & { error?: { message?: string } }
    if (response.status === 401) throw new GoogleAuthError('Google Calendar access was revoked or expired. Connect again in Settings.')
    if (!response.ok) throw new Error(`Google Calendar returned an error (${response.status})${json?.error?.message ? `: ${json.error.message}` : ''}`)
    return json
  }

  const pages = async <T>(path: string, params: Record<string, string>): Promise<T[]> => {
    const items: T[] = []
    let pageToken = ''
    do {
      const result = await get<{ items?: T[]; nextPageToken?: string }>(path, { ...params, ...(pageToken && { pageToken }) })
      items.push(...(result.items ?? []))
      pageToken = result.nextPageToken ?? ''
    } while (pageToken)
    return items
  }

  return {
    listCalendars: () => pages<GoogleCalendarEntry>('/users/me/calendarList', { maxResults: '250' }),

    listEvents: (calendarId: string, from: number, to: number) =>
      pages<GoogleEvent>(`/calendars/${encodeURIComponent(calendarId)}/events`, {
        singleEvents: 'true',
        timeMin: new Date(from).toISOString(),
        timeMax: new Date(to).toISOString(),
        maxResults: '2500',
      }),
  }
}

export async function revokeGoogleToken(fetchFn: typeof fetch, refreshToken: string) {
  try {
    await fetchFn(REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refreshToken }).toString(),
    })
  } catch {}
}
