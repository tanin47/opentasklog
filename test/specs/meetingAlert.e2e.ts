import { $$, browser, expect } from '@wdio/globals'
import { byTestId, openSettings, resetApp } from '../pageobjects/app.ts'

const MINUTE = 60 * 1000

interface TestHooks {
    api: {
        createMeeting(input: { title: string; projectId: string | null; startedAt: number; endedAt: number }): string
        createProject(input: { name: string; color: string; client: string; hourlyRateCents: number | null }): string
        updateTask(id: string, patch: { canceled?: boolean }): void
    }
    meetingAlerts: { tick(now?: number): void }
    notifications: { title: string; body: string }[]
}

const meeting = (title: string, inMinutes: number, project = '') =>
    browser.electron.execute((_electron, name, ms, projectName) => {
        const t = (globalThis as unknown as { opentasklogTest: TestHooks }).opentasklogTest
        const projectId = projectName ? t.api.createProject({ name: projectName, color: '#3b82f6', client: '', hourlyRateCents: null }) : null
        const startedAt = Date.now() + ms
        return t.api.createMeeting({ title: name, projectId, startedAt, endedAt: startedAt + 30 * 60 * 1000 })
    }, title, inMinutes * MINUTE, project)

const cancel = (taskId: string) =>
    browser.electron.execute((_electron, id) => {
        ;(globalThis as unknown as { opentasklogTest: TestHooks }).opentasklogTest.api.updateTask(id, { canceled: true })
    }, taskId)

const tick = () =>
    browser.electron.execute(() => (globalThis as unknown as { opentasklogTest: TestHooks }).opentasklogTest.meetingAlerts.tick())

const notifications = () =>
    browser.electron.execute(() => (globalThis as unknown as { opentasklogTest: TestHooks }).opentasklogTest.notifications)

let main = ''

async function switchToAlert() {
    await browser.waitUntil(async () => (await browser.getWindowHandles()).length > 1, { timeoutMsg: 'The meeting alert never opened' })
    for (const handle of await browser.getWindowHandles()) {
        if (handle === main) continue
        await browser.switchToWindow(handle)
        if ((await browser.getUrl()).endsWith('#meeting-alert')) break
    }
    await byTestId('meeting-alert').waitForDisplayed()
}

async function expectNoAlert() {
    await browser.switchToWindow(main)
    await browser.waitUntil(async () => (await browser.getWindowHandles()).length === 1, { timeoutMsg: 'The meeting alert is still open' })
}

describe('Meeting alert', () => {
    beforeEach(async () => {
        await resetApp()
        main = await browser.getWindowHandle()
    })

    afterEach(async () => {
        await browser.switchToWindow(main)
    })

    it('covers the screen a minute before a meeting starts and goes away when dismissed', async () => {
        await meeting('Later sync', 30)
        await meeting('Acme standup', 0.5, 'Acme')
        await tick()

        await switchToAlert()
        await expect($$('[data-testid="meeting-alert-item"]')).toBeElementsArrayOfSize(1)
        await expect(byTestId('meeting-alert-title')).toHaveText('Acme standup')
        await expect(byTestId('meeting-alert-project')).toHaveText('Acme')
        await expect(byTestId('meeting-alert-countdown')).toHaveText(expect.stringMatching(/^Starts in 0:[0-3]\d$/))

        await byTestId('meeting-alert-dismiss').click()
        await expectNoAlert()

        await tick()
        await browser.pause(300)
        expect((await browser.getWindowHandles()).length).toBe(1)

        const sent = await notifications()
        expect(sent.map((n) => n.title)).toEqual(['Acme standup'])
        expect(sent[0].body).toMatch(/ – .* · Acme$/)
    })

    it('closes with Escape', async () => {
        await meeting('Escape sync', 0.5)
        await tick()

        await switchToAlert()
        await browser.keys('Escape')
        await expectNoAlert()
    })

    it('shows a meeting that already started, and opens it in the app', async () => {
        await meeting('Late review', -2)
        await tick()

        await switchToAlert()
        await expect(byTestId('meeting-alert-countdown')).toHaveText('Started 2 min ago')
        await byTestId('meeting-alert-open').click()
        await expectNoAlert()

        await expect(byTestId('view-title')).toHaveText('Calendar')
        await expect(byTestId('detail-title')).toHaveValue('Late review')
    })

    it('goes away when the meeting is canceled', async () => {
        const id = await meeting('Canceled call', 0.5)
        await tick()
        await switchToAlert()

        await cancel(id)
        await tick()
        await expectNoAlert()
    })

    it('follows the alert time in settings', async () => {
        await meeting('Planning', 4)
        await tick()
        await browser.pause(300)
        expect((await browser.getWindowHandles()).length).toBe(1)

        await openSettings('general')
        await expect(byTestId('meeting-alert-minutes')).toHaveValue('1')
        await byTestId('meeting-alert-minutes').selectByVisibleText('5 minutes before')
        await switchToAlert()
        await expect(byTestId('meeting-alert-title')).toHaveText('Planning')
        await byTestId('meeting-alert-dismiss').click()
        await expectNoAlert()

        await byTestId('meeting-alert-minutes').selectByVisibleText("Don't alert")
        await meeting('Quiet call', 0.5)
        await tick()
        await browser.pause(300)
        expect((await browser.getWindowHandles()).length).toBe(1)
    })
})
