import * as Sentry from '@sentry/electron/renderer'
import { mount } from 'svelte'
import Index from './index.svelte'
import MeetingAlert from './MeetingAlert.svelte'
import StartupError from './StartupError.svelte'
import { loadTheme } from './theme'

Sentry.init()

document.documentElement.dataset.theme = loadTheme()

const screens = { '#meeting-alert': MeetingAlert, '#startup-error': StartupError } as const
mount(screens[location.hash as keyof typeof screens] ?? Index, { target: document.getElementById('app')! })
