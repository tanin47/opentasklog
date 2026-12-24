import { createReadStream } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { Readable } from 'node:stream'
import { app, BrowserWindow, dialog, ipcMain, nativeImage, Notification, powerMonitor, protocol, screen, shell } from 'electron'
import { startAnalytics, type Track, type TrackedEvent, trackHandlers } from './analytics'
import { createApi } from './api'
import { ATTACHMENT_SCHEME, createAttachments } from './attachments'
import { BACKUP_INTERVAL_MS, createBackups } from './backup'
import { openDatabase } from './database'
import { migrateLegacyUserData } from './legacy'
import { AUTH_URL, CALENDAR_URL, REVOKE_URL, TOKEN_URL, type GoogleCalendarEntry, type GoogleEvent } from './google'
import { createGoogleSync, GOOGLE_SYNC_INTERVAL_MS } from './googleSync'
import { createIntegrations, memorySettingsStore, openFileSettingsStore } from './integrations'
import { renderInvoicePdf } from './invoicePdf'
import { ALERT_MINUTE_OPTIONS, createMeetingAlerts, DEFAULT_ALERT_MINUTES, type MeetingAlertHandlers } from './meetingAlerts'
import { fakeNotificationCenter, loadNotificationCenter } from './notifications'
import { badgesAllowed } from '../shared/format'
import type { DockTimerStatus, MeetingAlert } from '../shared/types'
import { createMonitor, type Handlers, type MonitorHost, type NotificationHandlers } from './monitor'
import { captureError, startSentry } from './sentry'
import { showStartupError } from './startupError'
import { checkForUpdatesNow, handleSquirrelEvent, startAutoUpdater } from './updater'

declare const MAIN_WINDOW_WEBPACK_ENTRY: string
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string
declare const GOOGLE_CLIENT_ID: string
declare const GOOGLE_CLIENT_SECRET: string

const POLL_INTERVAL_MS = 15 * 1000
const ALERT_INTERVAL_MS = 5 * 1000

const overlays = new Set<BrowserWindow>()
const appWindows = () => BrowserWindow.getAllWindows().filter((w) => !overlays.has(w))

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 760,
    minHeight: 480,
    show: false,
    backgroundColor: '#121c22',
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' as const } : { frame: false }),
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
    },
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.on('maximize', () => win.webContents.send('maximized', true))
  win.on('unmaximize', () => win.webContents.send('maximized', false))
  win.once('ready-to-show', () => win.show())
  win.loadURL(MAIN_WINDOW_WEBPACK_ENTRY)
  return win
}

const focusWindow = () => {
  const win = appWindows()[0] ?? createWindow()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function createFakeMercury() {
  const state = {
    requests: [] as { method: string; url: string; authorization: string; body: unknown }[],
    customers: [] as { id: string; name: string; email: string }[],
    failWith: null as { status: number; body: unknown } | null,
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  return {
    state,
    reset() {
      state.requests = []
      state.customers = []
      state.failWith = null
    },
    async fetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
      const url = new URL(String(input))
      const method = init?.method ?? 'GET'
      const body = init?.body ? JSON.parse(String(init.body)) : null
      state.requests.push({ method, url: url.href, authorization: new Headers(init?.headers).get('Authorization') ?? '', body })
      if (state.failWith) return json(state.failWith.body, state.failWith.status)
      const route = `${method} ${url.pathname.replace(/^\/api\/v1/, '')}`
      if (route === 'GET /accounts') {
        return json({
          accounts: [
            { id: 'acc-checking', name: 'Mercury Checking', nickname: null, accountNumber: '1234567890', kind: 'checking', status: 'active' },
            { id: 'acc-savings', name: 'Mercury Savings', nickname: 'Reserve', accountNumber: '9876543210', kind: 'savings', status: 'active' },
            { id: 'acc-card', name: 'Credit', kind: 'creditCard', status: 'active' },
          ],
        })
      }
      if (route === 'GET /ar/customers') return json({ customers: state.customers, page: {} })
      if (route === 'POST /ar/customers') {
        const customer = { id: `cus-${state.customers.length + 1}`, name: body.name, email: body.email }
        state.customers.push(customer)
        return json(customer)
      }
      if (route === 'POST /ar/invoices') return json({ id: `mercury-${body.invoiceNumber}`, invoiceNumber: body.invoiceNumber, status: 'Unpaid' })
      return json({ errors: { message: 'Not found' } }, 404)
    },
  }
}

function createFakeGoogle() {
  const state = {
    authUrl: '',
    calendars: [] as GoogleCalendarEntry[],
    events: {} as Record<string, GoogleEvent[]>,
    revoked: [] as string[],
    tokenError: null as string | null,
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  return {
    state,
    reset() {
      state.authUrl = ''
      state.calendars = [{ id: 'me@example.com', summary: 'me@example.com', primary: true }]
      state.events = {}
      state.revoked = []
      state.tokenError = null
    },
    async fetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
      const url = new URL(String(input))
      const form = new URLSearchParams(typeof init?.body === 'string' ? init.body : '')
      if (url.href === TOKEN_URL) {
        if (state.tokenError) return json({ error: state.tokenError }, 400)
        if (form.get('grant_type') === 'authorization_code') {
          return json({ access_token: 'access-1', refresh_token: `refresh-${form.get('code')}`, expires_in: 3600 })
        }
        return json({ access_token: 'access-2', expires_in: 3600 })
      }
      if (url.href.startsWith(REVOKE_URL)) {
        state.revoked.push(form.get('token') ?? '')
        return json({})
      }
      if (state.tokenError) return json({ error: { message: 'Invalid Credentials' } }, 401)
      const path = url.href.slice(CALENDAR_URL.length).split('?')[0]
      if (path === '/users/me/calendarList') return json({ items: state.calendars })
      const events = /^\/calendars\/([^/]+)\/events$/.exec(path)
      if (events) {
        const from = Date.parse(url.searchParams.get('timeMin') ?? '')
        const to = Date.parse(url.searchParams.get('timeMax') ?? '')
        const items = (state.events[decodeURIComponent(events[1])] ?? []).filter((e) => {
          const start = Date.parse(e.start?.dateTime ?? e.start?.date ?? '')
          const end = Date.parse(e.end?.dateTime ?? e.end?.date ?? '')
          return end > from && start < to
        })
        return json({ items })
      }
      return json({ error: { message: 'Not found' } }, 404)
    },
  }
}

const testing = process.argv.includes('--db=:memory:')
const squirrelEvent = handleSquirrelEvent()
if (!squirrelEvent && !testing) startSentry()
protocol.registerSchemesAsPrivileged([{ scheme: ATTACHMENT_SCHEME, privileges: { standard: true, secure: true, stream: true } }])

const trackedEvents: TrackedEvent[] = []
const track: Track = testing
  ? (event, props) => void trackedEvents.push({ event, props })
  : startAnalytics(!squirrelEvent)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

async function start() {
  const dbArg = process.argv.find((arg) => arg.startsWith('--db='))
  if (!dbArg) migrateLegacyUserData(app.getPath('appData'), app.getPath('userData'))
  const dbPath = dbArg ? dbArg.slice('--db='.length) : path.join(app.getPath('userData'), 'opentasklog.sqlite')
  const db = await openDatabase(dbPath, !app.isPackaged)
  const api = createApi(db)
  const notifications: { title: string; body: string }[] = []

  const host: MonitorHost = {
    setBadge: (text) => app.dock?.setBadge(text),
    notify: (title, body) => {
      if (testing) {
        notifications.push({ title, body })
        return
      }
      if (!Notification.isSupported()) return
      const notification = new Notification({ title, body })
      notification.on('click', focusWindow)
      notification.show()
    },
    sendAway: (prompt) => appWindows().forEach((w) => w.webContents.send('away', prompt)),
    isFocused: () => appWindows().some((w) => w.isFocused()),
  }
  const monitor = createMonitor(api, host)
  const testPdf = { path: '' }
  const testSettings = memorySettingsStore()
  const fakeMercury = createFakeMercury()
  const settingsStore = testing ? testSettings : await openFileSettingsStore(path.join(app.getPath('userData'), 'integrations.json'))
  const integrations = createIntegrations(api, settingsStore, testing ? fakeMercury.fetch : fetch)
  const fakeGoogle = createFakeGoogle()
  fakeGoogle.reset()
  const googleClient = testing
    ? { clientId: 'test-client', clientSecret: 'test-secret' }
    : GOOGLE_CLIENT_ID
      ? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET }
      : null
  const googleSync = createGoogleSync(api, settingsStore, googleClient, testing ? fakeGoogle.fetch : fetch, {
    openExternal(url) {
      if (testing) fakeGoogle.state.authUrl = url
      else if (url.startsWith(AUTH_URL)) void shell.openExternal(url)
    },
    onSignedIn: () => {
      if (!testing) focusWindow()
    },
    onChanged: () => appWindows().forEach((w) => w.webContents.send('data-changed')),
  })

  const testBackup = { folder: '', file: '', exportPath: '', opened: [] as string[] }
  const dialogWindow = () => appWindows().find((w) => w.isFocused()) ?? appWindows()[0]

  const attachmentsArg = process.argv.find((arg) => arg.startsWith('--attachments='))
  const testAttachments = { savePath: '', opened: [] as string[] }
  const attachments = createAttachments(db, {
    dir: attachmentsArg
      ? attachmentsArg.slice('--attachments='.length)
      : testing
        ? path.join(app.getPath('temp'), 'opentasklog-test-attachments')
        : path.join(app.getPath('userData'), 'attachments'),
    tempDir: app.getPath('temp'),
    async openFile(file) {
      if (!testing) return shell.openPath(file)
      testAttachments.opened.push(file)
      return ''
    },
    async pickSavePath(name) {
      if (testing) return testAttachments.savePath || null
      const options = { defaultPath: path.join(app.getPath('downloads'), name) }
      const win = dialogWindow()
      const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
      return result.canceled || !result.filePath ? null : result.filePath
    },
    async makeThumbnail(file) {
      try {
        const thumbnail = await nativeImage.createThumbnailFromPath(file, { width: 256, height: 256 })
        return thumbnail.isEmpty() ? null : new Uint8Array(thumbnail.toPNG())
      } catch {
        return null
      }
    },
  })
  protocol.handle(ATTACHMENT_SCHEME, async (request) => {
    const image = await attachments.preview(new URL(request.url).pathname.slice(1)).catch(() => null)
    if (!image) return new Response('No preview', { status: 404 })
    return new Response(Readable.toWeb(createReadStream(image.file)) as ReadableStream, {
      headers: { 'Content-Type': image.mimeType, 'X-Content-Type-Options': 'nosniff' },
    })
  })
  const backups = createBackups(db, settingsStore, {
    async pickFolder() {
      if (testing) return testBackup.folder ? { folder: testBackup.folder } : null
      const options = {
        title: 'Choose a backup folder',
        properties: ['openDirectory' as const, 'createDirectory' as const],
        securityScopedBookmarks: process.mas,
      }
      const win = dialogWindow()
      const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
      if (result.canceled || !result.filePaths[0]) return null
      return { folder: result.filePaths[0], ...(result.bookmarks?.[0] && { bookmark: result.bookmarks[0] }) }
    },
    async pickFile(defaultPath) {
      if (testing) return testBackup.file || null
      const options = {
        title: 'Choose a backup to restore',
        defaultPath,
        properties: ['openFile' as const],
        filters: [{ name: 'OpenTasklog backup', extensions: ['json'] }],
      }
      const win = dialogWindow()
      const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
      return result.canceled ? null : (result.filePaths[0] ?? null)
    },
    async pickExportPath(name) {
      if (testing) return testBackup.exportPath || null
      const options = {
        title: 'Export all data',
        defaultPath: path.join(app.getPath('downloads'), name),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      }
      const win = dialogWindow()
      const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
      return result.canceled || !result.filePath ? null : result.filePath
    },
    async openFolder(folder) {
      if (!testing) return shell.openPath(folder)
      testBackup.opened.push(folder)
      return ''
    },
    tempDir: app.getPath('temp'),
    beforeRestorePath: testing ? null : path.join(app.getPath('userData'), 'opentasklog-before-restore.json'),
    attachments,
    onRestored: () => monitor.reset(),
  })

  const fakeNotifications = Object.assign(fakeNotificationCenter(), { settingsOpened: 0 })
  const notificationCenter = testing ? fakeNotifications : loadNotificationCenter()
  const getPermission = () => notificationCenter?.getSettings().catch(() => null) ?? Promise.resolve(null)
  const dockTimerEnabled = () => settingsStore.read().dockTimer !== false
  const dockTimerStatus = async (): Promise<DockTimerStatus> => ({ enabled: dockTimerEnabled(), permission: await getPermission() })
  const markNotificationsExplained = () => settingsStore.write({ ...settingsStore.read(), notificationsExplained: true })
  const requestPermission = () => notificationCenter?.requestAuthorization().catch(() => null)
  monitor.setBadgeEnabled(dockTimerEnabled())

  const alertMinutes = () => {
    const minutes = settingsStore.read().meetingAlertMinutes
    return minutes === undefined ? DEFAULT_ALERT_MINUTES : minutes
  }
  const showOverlays = (alerts: MeetingAlert[]) => {
    if (overlays.size > 0) {
      overlays.forEach((w) => w.webContents.send('meeting-alerts', alerts))
      return
    }
    const primary = screen.getPrimaryDisplay().id
    for (const display of screen.getAllDisplays()) {
      const win = new BrowserWindow({
        ...display.bounds,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        webPreferences: { preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY },
      })
      overlays.add(win)
      win.setAlwaysOnTop(true, 'screen-saver')
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
      win.on('closed', () => {
        if (!overlays.delete(win)) return
        meetingAlerts.dismiss()
      })
      win.once('ready-to-show', () => {
        win.showInactive()
        if (display.id === primary) win.focus()
      })
      win.loadURL(`${MAIN_WINDOW_WEBPACK_ENTRY}#meeting-alert`)
    }
  }
  const closeOverlays = () => {
    const windows = [...overlays]
    overlays.clear()
    windows.forEach((w) => w.destroy())
  }
  const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const notifyMeeting = (alert: MeetingAlert) => {
    const body = `${clock(alert.startedAt)} – ${clock(alert.endedAt)}${alert.projectName ? ` · ${alert.projectName}` : ''}`
    if (testing) {
      notifications.push({ title: alert.title, body })
      return
    }
    if (process.platform === 'darwin' || !Notification.isSupported()) return
    const notification = new Notification({ title: alert.title, body })
    notification.on('click', () => meetingAlertHandlers.openMeetingFromAlert(alert.taskId))
    notification.show()
  }
  const meetingAlerts = createMeetingAlerts(api, {
    update: (alerts) => (alerts.length > 0 ? showOverlays(alerts) : closeOverlays()),
    notify: notifyMeeting,
  }, alertMinutes)
  const meetingAlertHandlers: MeetingAlertHandlers = {
    getMeetingAlerts: () => meetingAlerts.get(),
    dismissMeetingAlerts: () => meetingAlerts.dismiss(),
    openMeetingFromAlert(taskId) {
      meetingAlerts.dismiss()
      focusWindow()
      appWindows()[0]?.webContents.send('open-task', taskId)
    },
    getMeetingAlertMinutes: alertMinutes,
    setMeetingAlertMinutes(minutes) {
      if (minutes !== null && !ALERT_MINUTE_OPTIONS.includes(minutes)) throw new Error('Unknown alert time')
      settingsStore.write({ ...settingsStore.read(), meetingAlertMinutes: minutes })
      meetingAlerts.tick()
      return alertMinutes()
    },
  }

  const notificationHandlers: NotificationHandlers = {
    getDockTimer: dockTimerStatus,
    async setDockTimer(enabled) {
      settingsStore.write({ ...settingsStore.read(), dockTimer: enabled })
      monitor.setBadgeEnabled(enabled)
      if (enabled && (await getPermission())?.authorization === 'notDetermined') await requestPermission()
      return dockTimerStatus()
    },
    async requestNotifications() {
      markNotificationsExplained()
      await requestPermission()
      return dockTimerStatus()
    },
    async getNotificationsPrompt() {
      if (!app.dock || !dockTimerEnabled() || settingsStore.read().notificationsExplained) return null
      const permission = await getPermission()
      return permission && !badgesAllowed(permission) ? permission : null
    },
    dismissNotifications: markNotificationsExplained,
    async openNotificationSettings() {
      if ((await getPermission())?.authorization === 'notDetermined') {
        await requestPermission()
        const permission = await getPermission()
        if (permission && badgesAllowed(permission)) return
      }
      if (testing) {
        fakeNotifications.settingsOpened++
        return
      }
      await shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension')
    },
  }

  const exportInvoicePdf = async (invoiceId: string) => {
    const { invoice, items } = api.getInvoice(invoiceId)
    const pdf = await renderInvoicePdf(invoice, items)
    let file = testPdf.path
    if (!testing) {
      const win = dialogWindow()
      const options = {
        defaultPath: path.join(app.getPath('downloads'), `${invoice.number.replace(/[/\\:*?"<>|]/g, '-')}.pdf`),
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      }
      const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return null
      file = result.filePath
    }
    await fs.writeFile(file, pdf)
    if (!testing) void shell.openPath(file)
    return file
  }

  const { recordInvoiceSend: _, syncExternalMeetings: _sync, removeUpcomingExternalMeetings: _remove, ...publicApi } = api
  const handlers: Handlers = {
    ...publicApi,
    ...integrations,
    ...googleSync.handlers,
    ...backups.handlers,
    ...attachments.handlers,
    getAway: () => monitor.getAway(),
    resolveAway: monitor.resolveAway,
    ...notificationHandlers,
    ...meetingAlertHandlers,
    exportInvoicePdf,
  }

  const trackedHandlers = trackHandlers(handlers, api, track)
  ipcMain.handle('api', (_event, method: string, args: unknown[]) => {
    if (!Object.hasOwn(trackedHandlers, method)) throw new Error(`Unknown API method: ${method}`)
    const result = (trackedHandlers[method as keyof typeof trackedHandlers] as (...a: unknown[]) => unknown)(...args)
    monitor.tick()
    meetingAlerts.tick()
    return result
  })

  const testTitleBar = { updateChecks: 0 }
  ipcMain.handle('title-bar', (event, action: string) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    switch (action) {
      case 'minimize':
        return win?.minimize()
      case 'toggle-maximize':
        return win?.isMaximized() ? win.unmaximize() : win?.maximize()
      case 'close':
        return win?.close()
      case 'is-maximized':
        return win?.isMaximized() ?? false
      case 'version':
        return app.getVersion()
      case 'check-for-updates':
        if (testing) {
          testTitleBar.updateChecks++
          return
        }
        return checkForUpdatesNow()
      default:
        throw new Error(`Unknown title bar action: ${action}`)
    }
  })

  if (testing) {
    Object.assign(globalThis, {
      opentasklogTest: {
        api,
        monitor,
        meetingAlerts,
        notifications,
        notificationCenter: fakeNotifications,
        nativeNotificationSettings: () => loadNotificationCenter()?.getSettings() ?? null,
        pdf: testPdf,
        backup: testBackup,
        backups,
        attachments: testAttachments,
        mercury: fakeMercury,
        google: fakeGoogle,
        googleSync,
        events: trackedEvents,
        titleBar: testTitleBar,
        failStartup(message: string) {
          const hooks = (globalThis as unknown as { opentasklogTest: object }).opentasklogTest
          Object.assign(hooks, { startupError: showStartupError(new Error(message), MAIN_WINDOW_WEBPACK_ENTRY, MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY, true) })
        },
        reset: () => {
          testTitleBar.updateChecks = 0
          testSettings.clear()
          testBackup.folder = ''
          testBackup.file = ''
          testBackup.exportPath = ''
          testBackup.opened = []
          testAttachments.savePath = ''
          testAttachments.opened = []
          fakeMercury.reset()
          fakeGoogle.reset()
          db.exec('DELETE FROM attachments; DELETE FROM invoice_sends; DELETE FROM invoice_items; DELETE FROM invoices; DELETE FROM time_entries; DELETE FROM checklist_items; DELETE FROM tasks; DELETE FROM meeting_series; DELETE FROM projects;')
          notifications.length = 0
          fakeNotifications.reset()
          fakeNotifications.settingsOpened = 0
          monitor.setBadgeEnabled(true)
          trackedEvents.length = 0
          monitor.reset()
          meetingAlerts.reset()
        },
      },
    })
  } else {
    setInterval(() => {
      monitor.checkIdle(powerMonitor.getSystemIdleTime())
      monitor.tick()
    }, POLL_INTERVAL_MS)
    if (app.dock) setInterval(() => monitor.updateBadge(), 1000)
    setInterval(() => meetingAlerts.tick(), ALERT_INTERVAL_MS)
    setInterval(() => api.extendMeetings(), 60 * 60 * 1000)
    setInterval(() => void googleSync.sync(), GOOGLE_SYNC_INTERVAL_MS)
    powerMonitor.on('resume', () => void googleSync.sync())
    powerMonitor.on('resume', () => meetingAlerts.tick())
    powerMonitor.on('unlock-screen', () => meetingAlerts.tick())
    powerMonitor.on('suspend', () => monitor.markAway(Date.now(), 'asleep'))
    powerMonitor.on('lock-screen', () => monitor.markAway(Date.now(), 'locked'))
    powerMonitor.on('resume', () => monitor.markBack())
    powerMonitor.on('unlock-screen', () => monitor.markBack())
    setInterval(() => {
      if (backups.tick()) track('backup_written', { trigger: 'auto' })
    }, BACKUP_INTERVAL_MS)
    startAutoUpdater()
  }

  app.on('will-quit', () => {
    backups.tick()
    db.close()
  })

  api.extendMeetings()
  if (!testing) void googleSync.sync()
  createWindow()
  monitor.tick()
  meetingAlerts.tick()
  track('app_started')

  app.on('activate', () => {
    if (appWindows().length === 0) createWindow()
  })
}

app.whenReady().then(async () => {
  if (squirrelEvent) return
  try {
    await start()
  } catch (error) {
    captureError(error)
    showStartupError(error, MAIN_WINDOW_WEBPACK_ENTRY, MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY, testing)
  }
})
