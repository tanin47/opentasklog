import { contextBridge, ipcRenderer, webUtils } from 'electron'

contextBridge.exposeInMainWorld('opentasklog', {
  platform: process.platform,
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  call: (method: string, ...args: unknown[]) => ipcRenderer.invoke('api', method, args),
  onAway: (callback: (prompt: unknown) => void) => ipcRenderer.on('away', (_event, prompt) => callback(prompt)),
  onMeetingAlerts: (callback: (alerts: unknown) => void) => ipcRenderer.on('meeting-alerts', (_event, alerts) => callback(alerts)),
  onOpenTask: (callback: (taskId: string) => void) => ipcRenderer.on('open-task', (_event, taskId) => callback(taskId)),
  onDataChanged: (callback: () => void) => ipcRenderer.on('data-changed', () => callback()),
  startupError: (action: string) => ipcRenderer.invoke('startup-error', action),
  titleBar: (action: string) => ipcRenderer.invoke('title-bar', action),
  onMaximized: (callback: (maximized: boolean) => void) => ipcRenderer.on('maximized', (_event, maximized) => callback(maximized)),
})
