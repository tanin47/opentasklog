import { browser, expect } from '@wdio/globals'
import { addTask, byTestId, openTask, resetApp } from '../pageobjects/app.ts'

type TestHooks = { opentasklogTest: { titleBar: { updateChecks: number } } }

const updateChecks = () => browser.electron.execute(() => (globalThis as unknown as TestHooks).opentasklogTest.titleBar.updateChecks)
const isMaximized = () => browser.electron.execute((electron) => electron.BrowserWindow.getAllWindows()[0].isMaximized())

describe('Title bar', () => {
    beforeEach(resetApp)

    if (process.platform === 'darwin') {
        it('uses the native title bar on Mac', async () => {
            await expect(byTestId('app-menu-button')).not.toBeExisting()
            await expect(byTestId('window-controls')).not.toBeExisting()
        })
        return
    }

    it('opens About from the app menu', async () => {
        await byTestId('app-menu-button').click()
        await byTestId('app-menu-about').click()
        await expect(byTestId('about-dialog')).toBeDisplayed()
        const version = await browser.electron.execute((electron) => electron.app.getVersion())
        await expect(byTestId('about-version')).toHaveText(`Version ${version}`)
        await byTestId('about-close').click()
        await expect(byTestId('about-dialog')).not.toBeDisplayed()
    })

    it('checks for updates from the app menu', async () => {
        await byTestId('app-menu-button').click()
        await byTestId('app-menu-check-updates').click()
        await browser.waitUntil(async () => (await updateChecks()) === 1)
        await expect(byTestId('app-menu')).not.toBeExisting()
    })

    it('moves the app menu to the tab bar when the sidebar is collapsed', async () => {
        await expect(byTestId('sidebar').$('[data-testid="app-menu-button"]')).toBeExisting()
        await byTestId('collapse-sidebar').click()
        await expect(byTestId('app-menu-button')).toBeDisplayed()
        await expect(byTestId('sidebar')).not.toBeExisting()
    })

    it('moves the window controls to the task panel when a task is open', async () => {
        await expect(byTestId('window-controls')).toBeDisplayed()
        await addTask('Controls task')
        await openTask('Controls task')
        await expect(byTestId('task-detail').$('[data-testid="window-controls"]')).toBeDisplayed()
        await byTestId('detail-close').click()
        await expect(byTestId('task-detail')).not.toBeExisting()
        await expect(byTestId('window-controls')).toBeDisplayed()
    })

    if (process.platform === 'win32') {
        it('maximizes and restores the window', async () => {
            await byTestId('window-maximize').click()
            await browser.waitUntil(isMaximized)
            await expect(byTestId('window-maximize')).toHaveAttribute('data-maximized', 'true')
            await byTestId('window-maximize').click()
            await browser.waitUntil(async () => !(await isMaximized()))
            await expect(byTestId('window-maximize')).toHaveAttribute('data-maximized', 'false')
        })
    }
})
