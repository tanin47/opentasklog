import { $, browser, expect } from '@wdio/globals'
import { addProject, byTestId, closeSettings, openSettings, resetApp, taskRow } from '../pageobjects/app.ts'

type FakeEvent = {
    id: string
    status?: string
    summary?: string
    htmlLink?: string
    start: { dateTime?: string; date?: string }
    end: { dateTime?: string; date?: string }
    attendees?: { self?: boolean; responseStatus?: string }[]
}

type FakeGoogle = {
    authUrl: string
    calendars: { id: string; summary: string; primary?: boolean }[]
    events: Record<string, FakeEvent[]>
    revoked: string[]
    tokenError: string | null
}

type Hooks = { opentasklogTest: { google: { state: FakeGoogle } } }

const PRIMARY = 'me@example.com'
const pad = (n: number) => String(n).padStart(2, '0')

const at = (dayOffset: number, hour: number, minute = 0) => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, hour, minute)
}

const day = (offset: number) => {
    const d = at(offset, 0)
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const event = (id: string, summary: string, dayOffset: number, hour: number, minutes = 60, extra: Partial<FakeEvent> = {}): FakeEvent => ({
    id,
    summary,
    htmlLink: `https://www.google.com/calendar/event?eid=${id}`,
    start: { dateTime: at(dayOffset, hour).toISOString() },
    end: { dateTime: new Date(at(dayOffset, hour).getTime() + minutes * 60000).toISOString() },
    ...extra,
})

const setEvents = (calendarId: string, events: FakeEvent[]) =>
    browser.electron.execute(
        (_electron, id, list) => {
            (globalThis as unknown as Hooks).opentasklogTest.google.state.events[id] = list
        },
        calendarId,
        events,
    )

const googleState = () => browser.electron.execute(() => (globalThis as unknown as Hooks).opentasklogTest.google.state)

const block = (date: string, title: string) =>
    $(`[data-testid="calendar-day"][data-date="${date}"] [data-testid="calendar-block"][data-title="${title}"]`)

async function connect() {
    await openSettings('calendar')
    await byTestId('google-connect').click()
    await expect(byTestId('google-waiting')).toBeDisplayed()
    await browser.waitUntil(async () => !!(await googleState()).authUrl)
    await browser.electron.execute(async () => {
        const auth = new URL((globalThis as unknown as Hooks).opentasklogTest.google.state.authUrl)
        await fetch(`${auth.searchParams.get('redirect_uri')}/?code=abc&state=${auth.searchParams.get('state')}`)
    })
    await expect(byTestId('google-account')).toHaveText(PRIMARY)
}

async function syncNow() {
    await openSettings('calendar')
    await byTestId('google-sync').click()
    await expect(byTestId('google-sync')).toBeEnabled()
    await closeSettings()
}

describe('Google Calendar', () => {
    beforeEach(resetApp)

    it('connects and adds meetings from the primary calendar', async () => {
        await setEvents(PRIMARY, [event('e1', 'Client call', 1, 10)])
        await connect()
        await expect(byTestId('google-last-synced')).toHaveText(expect.stringContaining('Synced'))
        const state = await googleState()
        const auth = new URL(state.authUrl)
        expect(auth.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/calendar.readonly')
        expect(auth.searchParams.get('code_challenge_method')).toBe('S256')
        await closeSettings()

        await byTestId('nav-calendar').click()
        await byTestId('calendar-today').click()
        if (!(await block(day(1), 'Client call').isExisting())) await byTestId('calendar-next').click()
        const meeting = block(day(1), 'Client call')
        await expect(meeting).toHaveAttribute('data-source', 'google')
        await expect(meeting).toHaveAttribute('data-status', 'upcoming')
        await meeting.click()
        await expect(byTestId('detail-title')).toHaveAttribute('readonly')
        await expect(byTestId('detail-source-link')).toHaveAttribute('href', 'https://www.google.com/calendar/event?eid=e1')
        await expect(byTestId('detail-repeat')).not.toBeExisting()
        await expect(byTestId('calendar-block-resize')).not.toBeExisting()
    })

    it('follows changes in Google but keeps meetings that already happened', async () => {
        await setEvents(PRIMARY, [
            event('moved', 'Planning', 1, 10),
            event('dropped', 'Sync', 2, 11),
            event('past', 'Review', -1, 9),
        ])
        await connect()
        await closeSettings()
        await byTestId('nav-inbox').click()
        await taskRow('Review').$('[data-testid="task-title"]').click()
        await byTestId('meeting-happened').click()

        await setEvents(PRIMARY, [
            event('moved', 'Sprint planning', 1, 14, 30),
            event('past', 'Renamed review', -1, 9, 120),
        ])
        await syncNow()

        await expect(taskRow('Sprint planning')).toBeExisting()
        await expect(taskRow('Planning')).not.toBeExisting()
        await expect(taskRow('Sync')).not.toBeExisting()
        await byTestId('toggle-done').click()
        await expect(taskRow('Review')).toBeExisting()
        await expect(taskRow('Renamed review')).not.toBeExisting()
    })

    it("skips all-day events and ones you declined", async () => {
        await setEvents(PRIMARY, [
            event('ok', 'Standup', 1, 9),
            { id: 'allday', summary: 'Holiday', start: { date: day(1) }, end: { date: day(2) } },
            event('no', 'Declined chat', 1, 15, 60, { attendees: [{ self: true, responseStatus: 'declined' }] }),
        ])
        await connect()
        await closeSettings()
        await byTestId('nav-inbox').click()
        await expect(taskRow('Standup')).toBeExisting()
        await expect(taskRow('Holiday')).not.toBeExisting()
        await expect(taskRow('Declined chat')).not.toBeExisting()
    })

    it('adds meetings from another calendar to its project', async () => {
        await addProject('Globex')
        await browser.electron.execute(() => {
            (globalThis as unknown as Hooks).opentasklogTest.google.state.calendars.push({ id: 'globex@group.calendar.google.com', summary: 'Globex' })
        })
        await setEvents('globex@group.calendar.google.com', [event('g1', 'Globex kickoff', 1, 13)])
        await connect()
        const globex = $('[data-testid="google-calendar"][data-calendar="globex@group.calendar.google.com"]')
        await expect(globex.$('[data-testid="google-calendar-enabled"]')).not.toBeChecked()
        await globex.$('[data-testid="google-calendar-project"]').selectByVisibleText('Globex')
        await globex.$('[data-testid="google-calendar-enabled"]').click()
        await expect(globex.$('[data-testid="google-calendar-enabled"]')).toBeChecked()
        await closeSettings()

        await $('[data-testid="nav-project-Globex"]').click()
        await expect(taskRow('Globex kickoff')).toBeExisting()

        await openSettings('calendar')
        await globex.$('[data-testid="google-calendar-enabled"]').click()
        await expect(globex.$('[data-testid="google-calendar-enabled"]')).not.toBeChecked()
        await closeSettings()
        await expect(taskRow('Globex kickoff')).not.toBeExisting()
    })

    it("doesn't bring back a meeting you deleted", async () => {
        await setEvents(PRIMARY, [event('e1', 'Client call', 1, 10)])
        await connect()
        await closeSettings()
        await byTestId('nav-inbox').click()
        await taskRow('Client call').$('[data-testid="task-title"]').click()
        await byTestId('task-delete').click()
        await byTestId('task-delete-confirm').click()
        await expect(taskRow('Client call')).not.toBeExisting()

        await syncNow()
        await expect(taskRow('Client call')).not.toBeExisting()
    })

    it('disconnects, removing upcoming meetings and keeping past ones', async () => {
        await setEvents(PRIMARY, [event('next', 'Next call', 1, 10), event('last', 'Last call', -1, 10)])
        await connect()
        await byTestId('google-disconnect').click()
        await byTestId('google-disconnect-confirm').click()
        await expect(byTestId('google-connect')).toBeDisplayed()
        expect((await googleState()).revoked).toEqual(['refresh-abc'])
        await closeSettings()

        await byTestId('nav-inbox').click()
        await expect(taskRow('Last call')).toBeExisting()
        await expect(taskRow('Next call')).not.toBeExisting()
    })

    it('asks to connect again when Google rejects the token', async () => {
        await connect()
        await browser.electron.execute(() => {
            (globalThis as unknown as Hooks).opentasklogTest.google.state.tokenError = 'invalid_grant'
        })
        await byTestId('google-sync').click()
        await expect(byTestId('google-error')).toHaveText(expect.stringContaining('Connect again'))
    })
})
