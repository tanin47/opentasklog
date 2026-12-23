import * as Sentry from '@sentry/electron/renderer'
import { mount } from 'svelte'
import Index from './index.svelte'
import MeetingAlert from './MeetingAlert.svelte'
import { loadTheme } from './theme'

Sentry.init()

document.documentElement.dataset.theme = loadTheme()

mount(location.hash === '#meeting-alert' ? MeetingAlert : Index, { target: document.getElementById('app')! })
