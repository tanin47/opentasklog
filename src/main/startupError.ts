import { app, BrowserWindow, clipboard, ipcMain, shell } from 'electron'
import type { StartupError } from '../shared/types'

export const ISSUES_URL = 'https://github.com/tanin47/opentasklog/issues/new'

export function describeError(error: unknown): StartupError {
  const message = error instanceof Error ? error.message : String(error)
  const stack = error instanceof Error && error.stack ? error.stack : message
  return { message, details: `OpenTasklog ${app.getVersion()} on ${process.platform} ${process.arch}\n\n${stack}`, dataFolder: app.getPath('userData') }
}

export function showStartupError(error: unknown, entry: string, preload: string, testing: boolean) {
  const startupError = describeError(error)
  const opened: string[] = []
  ipcMain.handle('startup-error', (_event, action: string) => {
    switch (action) {
      case 'get':
        return startupError
      case 'copy':
        return clipboard.writeText(startupError.details)
      case 'report':
        if (testing) return void opened.push(ISSUES_URL)
        return shell.openExternal(ISSUES_URL)
      case 'open-data-folder':
        if (testing) return void opened.push(startupError.dataFolder)
        return shell.openPath(startupError.dataFolder)
      case 'quit':
        return app.quit()
      default:
        throw new Error(`Unknown startup error action: ${action}`)
    }
  })

  const others = BrowserWindow.getAllWindows()
  const win = new BrowserWindow({
    width: 640,
    height: 520,
    minWidth: 480,
    minHeight: 360,
    title: "OpenTasklog couldn't start",
    backgroundColor: '#121c22',
    show: false,
    webPreferences: { preload },
  })
  win.setMenuBarVisibility(false)
  win.once('ready-to-show', () => win.show())
  win.on('closed', () => app.quit())
  win.loadURL(`${entry}#startup-error`)
  others.forEach((w) => w.destroy())
  return { opened }
}
