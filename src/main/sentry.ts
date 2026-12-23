import { app } from 'electron'
import * as Sentry from '@sentry/electron/main'
import type { Breadcrumb, ErrorEvent } from '@sentry/electron/main'

declare const SENTRY_ENVIRONMENT: string

export function maskText(text: string): string {
  return text.replace(/[\p{L}\p{M}\p{N}]/gu, (char) => {
    if (/[A-Z]/.test(char)) return 'A'
    if (/[a-z]/.test(char)) return 'a'
    if (/\p{N}/u.test(char)) return 'N'
    return /\p{Lu}/u.test(char) ? 'U' : 'u'
  })
}

function maskValue(value: unknown): unknown {
  if (typeof value === 'string') return maskText(value)
  if (Array.isArray(value)) return value.map(maskValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, maskValue(v)]))
  }
  return value
}

function maskBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  return {
    ...breadcrumb,
    ...(breadcrumb.message !== undefined && { message: maskText(breadcrumb.message) }),
    ...(breadcrumb.data && { data: maskValue(breadcrumb.data) as Breadcrumb['data'] }),
  }
}

// Renderer errors also go through the main process's beforeSend, so masking happens only here. Masking twice would
// turn the N, U and u placeholders into A and a.
export function maskEvent(event: ErrorEvent): ErrorEvent {
  if (event.message) event.message = maskText(event.message)
  if (event.logentry) {
    event.logentry = {
      ...event.logentry,
      ...(event.logentry.message !== undefined && { message: maskText(event.logentry.message) }),
      ...(event.logentry.params && { params: maskValue(event.logentry.params) as unknown[] }),
    }
  }
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = maskText(exception.value)
  }
  if (event.breadcrumbs) event.breadcrumbs = event.breadcrumbs.map(maskBreadcrumb)
  if (event.extra) event.extra = maskValue(event.extra) as ErrorEvent['extra']
  return event
}

export function startSentry() {
  Sentry.init({
    dsn: 'https://3a29f5ab2fe346b899dd843ee895688e@g.superintendent.app/6',
    environment: SENTRY_ENVIRONMENT,
    release: app.getVersion(),
    beforeSend: maskEvent,
  })
}

export function captureError(error: unknown) {
  Sentry.captureException(error)
}
