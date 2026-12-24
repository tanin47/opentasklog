import type { AwayPrompt, MeetingAlert, StartupError } from '../shared/types'
import type { Handlers } from '../main/monitor'

declare global {
  interface Window {
    opentasklog: {
      platform: string
      pathForFile(file: File): string
      call(method: string, ...args: unknown[]): Promise<unknown>
      onAway(callback: (prompt: AwayPrompt | null) => void): void
      onMeetingAlerts(callback: (alerts: MeetingAlert[]) => void): void
      onOpenTask(callback: (taskId: string) => void): void
      onDataChanged(callback: () => void): void
      startupError(action: 'get'): Promise<StartupError>
      startupError(action: 'copy' | 'report' | 'open-data-folder' | 'quit'): Promise<void>
      titleBar(action: 'minimize' | 'toggle-maximize' | 'close' | 'check-for-updates'): Promise<void>
      titleBar(action: 'is-maximized'): Promise<boolean>
      titleBar(action: 'version'): Promise<string>
      onMaximized(callback: (maximized: boolean) => void): void
    }
  }
}

type Client = { [K in keyof Handlers]: (...args: Parameters<Handlers[K]>) => Promise<ReturnType<Handlers[K]>> }

export const api = new Proxy({} as Client, {
  get: (_target, method: string) => (...args: unknown[]) => window.opentasklog.call(method, ...args),
})
