import { spawn } from 'node:child_process'
import * as path from 'node:path'
import { app, autoUpdater, dialog, shell } from 'electron'

const CHECK_INTERVAL_MS = 60 * 60 * 1000
const RELEASES_URL = 'https://github.com/tanin47/opentasklog/releases'
const LATEST_RELEASE_URL = 'https://api.github.com/repos/tanin47/opentasklog/releases/latest'

export function isNewerVersion(candidate: string, current: string): boolean {
  const parse = (version: string) => version.replace(/^v/, '').split('-')[0].split('.').map((n) => Number(n) || 0)
  const [a, b] = [parse(candidate), parse(current)]
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  }
  return false
}

// update.electronjs.org serves one RELEASES file per release, which belongs to the x64 build.
function manualUpdatePlatform(): string | null {
  if (process.platform === 'linux') return 'Linux'
  if (process.platform === 'win32' && process.arch === 'arm64') return 'Windows on Arm'
  return null
}

const usesAutoUpdater = () =>
  app.isPackaged && !process.mas && (process.platform === 'darwin' || process.platform === 'win32') && !manualUpdatePlatform()

async function fetchLatestTag(): Promise<string | null> {
  const response = await fetch(LATEST_RELEASE_URL, { headers: { Accept: 'application/vnd.github+json' } })
  if (!response.ok) throw new Error(`GitHub returned ${response.status}`)
  const { tag_name: tag } = (await response.json()) as { tag_name?: string }
  return tag ?? null
}

async function offerDownload(tag: string, platformName: string) {
  const { response: button } = await dialog.showMessageBox({
    type: 'info',
    buttons: ['Download', 'Later'],
    defaultId: 0,
    cancelId: 1,
    message: `OpenTasklog ${tag.replace(/^v/, '')} is available`,
    detail: `You have version ${app.getVersion()}. OpenTasklog doesn't update itself on ${platformName}, so download the new version and install it to update.`,
  })
  if (button === 0) void shell.openExternal(`${RELEASES_URL}/tag/${encodeURIComponent(tag)}`)
}

function startManualUpdateCheck(platformName: string) {
  let notified = app.getVersion()
  const check = async () => {
    try {
      const tag = await fetchLatestTag()
      if (!tag || !isNewerVersion(tag, notified)) return
      notified = tag.replace(/^v/, '')
      await offerDownload(tag, platformName)
    } catch (e) {
      console.error('Checking for updates failed', e)
    }
  }
  void check()
  setInterval(check, CHECK_INTERVAL_MS)
}

export function handleSquirrelEvent(): boolean {
  if (process.platform !== 'win32') return false
  const updateExe = path.resolve(path.dirname(process.execPath), '..', 'Update.exe')
  const exeName = path.basename(process.execPath)
  const run = (args: string[]) =>
    spawn(updateExe, args, { detached: true })
      .on('close', () => app.quit())
      .on('error', () => app.quit())
  switch (process.argv[1]) {
    case '--squirrel-install':
    case '--squirrel-updated':
      run([`--createShortcut=${exeName}`])
      return true
    case '--squirrel-uninstall':
      run([`--removeShortcut=${exeName}`])
      return true
    case '--squirrel-obsolete':
      app.quit()
      return true
    default:
      return false
  }
}

let downloadedRelease: string | null = null

async function promptRestart(releaseName: string) {
  const { response } = await dialog.showMessageBox({
    type: 'info',
    buttons: ['Restart', 'Later'],
    defaultId: 0,
    cancelId: 1,
    message: `${releaseName || 'A new version of OpenTasklog'} is ready to install`,
    detail: 'Restart OpenTasklog to finish updating. Otherwise, it updates the next time you quit.',
  })
  if (response === 0) autoUpdater.quitAndInstall()
}

export function startAutoUpdater() {
  if (!app.isPackaged || process.mas) return
  const platformName = manualUpdatePlatform()
  if (platformName) return startManualUpdateCheck(platformName)
  if (!usesAutoUpdater()) return

  try {
    autoUpdater.setFeedURL({ url: `https://update.electronjs.org/tanin47/opentasklog/${process.platform}-${process.arch}/${app.getVersion()}` })
  } catch (e) {
    console.error('Setting up updates failed', e)
    return
  }

  const check = () => autoUpdater.checkForUpdates()
  // Squirrel.Windows holds a lock on the first run after installing, so the first check would fail.
  const interval = setInterval(check, CHECK_INTERVAL_MS)
  if (!process.argv.includes('--squirrel-firstrun')) check()

  autoUpdater.on('error', (e) => console.error('Updating failed', e))
  autoUpdater.on('update-downloaded', async (_event, _notes, releaseName) => {
    clearInterval(interval)
    downloadedRelease = releaseName
    await promptRestart(releaseName)
  })
}

function waitForAutoUpdater(): Promise<'available' | 'not-available' | Error> {
  return new Promise((resolve) => {
    const done = (result: 'available' | 'not-available' | Error) => {
      autoUpdater.off('update-available', onAvailable)
      autoUpdater.off('update-not-available', onNotAvailable)
      autoUpdater.off('error', onError)
      resolve(result)
    }
    const onAvailable = () => done('available')
    const onNotAvailable = () => done('not-available')
    const onError = (e: Error) => done(e)
    autoUpdater.once('update-available', onAvailable)
    autoUpdater.once('update-not-available', onNotAvailable)
    autoUpdater.once('error', onError)
  })
}

const showUpToDate = () =>
  dialog.showMessageBox({ type: 'info', message: "You're up to date", detail: `OpenTasklog ${app.getVersion()} is the latest version.` })

const showCheckFailed = () =>
  dialog.showMessageBox({ type: 'warning', message: "Couldn't check for updates", detail: 'Check your internet connection and try again.' })

export async function checkForUpdatesNow() {
  if (!app.isPackaged || process.mas) {
    await dialog.showMessageBox({ type: 'info', message: "This copy of OpenTasklog doesn't check for updates", detail: `You have version ${app.getVersion()}.` })
    return
  }

  const platformName = manualUpdatePlatform()
  if (platformName) {
    try {
      const tag = await fetchLatestTag()
      if (tag && isNewerVersion(tag, app.getVersion())) await offerDownload(tag, platformName)
      else await showUpToDate()
    } catch (e) {
      console.error('Checking for updates failed', e)
      await showCheckFailed()
    }
    return
  }

  if (!usesAutoUpdater()) return
  if (downloadedRelease !== null) {
    await promptRestart(downloadedRelease)
    return
  }
  const result = waitForAutoUpdater()
  autoUpdater.checkForUpdates()
  const outcome = await result
  if (outcome === 'not-available') await showUpToDate()
  else if (outcome === 'available') {
    await dialog.showMessageBox({
      type: 'info',
      message: 'Downloading the update',
      detail: "A new version of OpenTasklog is downloading. You'll be asked to restart when it's ready.",
    })
  } else await showCheckFailed()
}
