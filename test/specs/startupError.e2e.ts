import { browser, expect } from '@wdio/globals'
import { byTestId, resetApp } from '../pageobjects/app.ts'

interface TestHooks {
    failStartup(message: string): void
    startupError: { opened: string[] }
}

const opened = () =>
    browser.electron.execute(() => (globalThis as unknown as { opentasklogTest: TestHooks }).opentasklogTest.startupError.opened)

describe('Startup error', () => {
    it('shows the error in a window instead of the app', async () => {
        await resetApp()
        await browser.electron.execute(() => (globalThis as unknown as { opentasklogTest: TestHooks }).opentasklogTest.failStartup('The database file is damaged'))
        await browser.waitUntil(async () => {
            const handles = await browser.getWindowHandles()
            if (handles.length !== 1) return false
            await browser.switchToWindow(handles[0])
            return (await browser.getUrl()).endsWith('#startup-error')
        }, { timeoutMsg: 'The startup error window never replaced the app' })

        await expect(byTestId('startup-error')).toBeDisplayed()
        await expect(byTestId('startup-error-message')).toHaveText('The database file is damaged')
        await expect(byTestId('startup-error-details')).toHaveText(expect.stringMatching(/^OpenTasklog \d+\.\d+\.\d+ on \w+ \w+\n\nError: The database file is damaged\n\s+at /))

        await byTestId('startup-error-copy').click()
        await expect(byTestId('startup-error-copy')).toHaveText('Copied')
        const copied = await browser.electron.execute((electron) => electron.clipboard.readText())
        expect(copied).toContain('Error: The database file is damaged')

        await byTestId('startup-error-report').click()
        await byTestId('startup-error-data').click()
        await browser.waitUntil(async () => (await opened()).length === 2)
        const userData = await browser.electron.execute((electron) => electron.app.getPath('userData'))
        expect(await opened()).toEqual(['https://github.com/tanin47/opentasklog/issues/new', userData])
    })
})
