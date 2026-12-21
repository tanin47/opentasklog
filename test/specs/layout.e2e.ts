import { $, browser, expect } from '@wdio/globals'
import { addTask, byTestId, openTask, resetApp, setInput, todayAt } from '../pageobjects/app.ts'

async function drag(testId: string, dx: number) {
    const handle = await byTestId(testId)
    await browser.action('pointer')
        .move({ origin: handle })
        .down()
        .move({ x: dx, y: 0, origin: 'pointer', duration: 100 })
        .up()
        .perform()
}

const widthOf = async (selector: string) => (await $(selector).getSize()).width

describe('Layout', () => {
    beforeEach(resetApp)

    it('resizes the sidebar and keeps the width after reload', async () => {
        const before = await widthOf('[data-testid="sidebar"]')
        await drag('resize-sidebar', 80)
        expect(await widthOf('[data-testid="sidebar"]')).toBeGreaterThan(before + 60)

        const resized = await widthOf('[data-testid="sidebar"]')
        await browser.refresh()
        await byTestId('nav-inbox').waitForDisplayed()
        expect(await widthOf('[data-testid="sidebar"]')).toBe(resized)

        await byTestId('resize-sidebar').doubleClick()
        expect(await widthOf('[data-testid="sidebar"]')).toBe(before)
    })

    it('resizes the task panel', async () => {
        await addTask('Panel task')
        await openTask('Panel task')
        const before = await widthOf('[data-testid="task-detail"]')
        await drag('resize-detail', -100)
        expect(await widthOf('[data-testid="task-detail"]')).toBeGreaterThan(before + 80)
    })

    it('keeps time entries on one line in a narrow task panel', async () => {
        await addTask('Narrow task')
        await openTask('Narrow task')
        await byTestId('add-entry').click()
        await setInput('entry-start', todayAt(9, 5))
        await setInput('entry-end', todayAt(11, 30))
        await byTestId('entry-save').click()
        await expect(byTestId('entry-duration')).toHaveText('2:25:00')

        await drag('resize-detail', 150)
        expect(await widthOf('[data-testid="task-detail"]')).toBe(260)

        const rowHeight = (await byTestId('entry-row').getSize()).height
        const durationHeight = (await byTestId('entry-duration').getSize()).height
        expect(rowHeight).toBeLessThan(durationHeight * 2.5)
        expect((await byTestId('entry-range').getSize()).height).toBe(durationHeight)
        await expect(byTestId('entry-range')).toHaveText(expect.stringMatching(/^9:05\sAM – 11:30\sAM$/))
    })

    it('keeps the task status on one line in a narrow task panel', async () => {
        await addTask('Narrow status task')
        await openTask('Narrow status task')
        await byTestId('detail-done').click()
        await expect(byTestId('detail-status')).toHaveText('Completed')

        await drag('resize-detail', 150)
        expect(await widthOf('[data-testid="task-detail"]')).toBe(260)

        const lineHeight = await browser.execute(() => {
            const label = document.querySelector('[data-testid="detail-status"] span')!
            return parseFloat(getComputedStyle(label).lineHeight)
        })
        expect((await byTestId('detail-status').$('span').getSize()).height).toBeLessThanOrEqual(lineHeight)
    })

    it('puts the task panel header in the title bar and keeps it there while scrolling', async () => {
        await addTask('Header task')
        await openTask('Header task')
        const detail = await byTestId('task-detail')
        const status = await byTestId('detail-status')
        const tabs = await byTestId('tabs')
        expect(await detail.getLocation('y')).toBe(0)
        expect(await status.getLocation('y')).toBeLessThan((await tabs.getLocation('y')) + (await tabs.getSize('height')))
        expect(await tabs.getLocation('x') + (await tabs.getSize('width'))).toBeLessThanOrEqual(await detail.getLocation('x'))
        await expect(status).toHaveText('Open task')

        const scrolls = await browser.execute(() => {
            const body = document.querySelector('[data-testid="detail-body"]')!
            return getComputedStyle(body).overflowY === 'auto' && !body.contains(document.querySelector('[data-testid="detail-status"]'))
        })
        expect(scrolls).toBe(true)

        await byTestId('detail-done').click()
        await expect(status).toHaveText('Completed')
    })

    it('collapses and expands the sidebar', async () => {
        await expect(byTestId('expand-sidebar')).not.toBeExisting()
        await byTestId('collapse-sidebar').click()
        await expect(byTestId('sidebar')).not.toBeExisting()
        await expect(byTestId('resize-sidebar')).not.toBeExisting()
        await expect(byTestId('tabs')).toBeDisplayed()

        await browser.refresh()
        await byTestId('expand-sidebar').waitForDisplayed()
        await expect(byTestId('sidebar')).not.toBeExisting()

        await byTestId('expand-sidebar').click()
        await expect(byTestId('sidebar')).toBeDisplayed()
        await expect(byTestId('expand-sidebar')).not.toBeExisting()
    })

    it('starts the tab bar at the main panel', async () => {
        const sidebar = await byTestId('sidebar')
        const tabs = await byTestId('tabs')
        const sidebarRight = (await sidebar.getLocation('x')) + (await sidebar.getSize('width'))
        expect(await tabs.getLocation('x')).toBeGreaterThanOrEqual(sidebarRight)
    })

    it('shows the status bar below both panels across the full width', async () => {
        const bar = await byTestId('status-bar')
        const sidebar = await byTestId('sidebar')
        const main = await $('main')
        const windowWidth = await browser.execute(() => window.innerWidth)

        expect(await bar.getLocation('x')).toBe(0)
        expect(await bar.getSize('width')).toBe(windowWidth)
        const barTop = await bar.getLocation('y')
        expect(barTop).toBeGreaterThanOrEqual((await sidebar.getLocation('y')) + (await sidebar.getSize('height')))
        expect(barTop).toBeGreaterThanOrEqual((await main.getLocation('y')) + (await main.getSize('height')))

        await expect(byTestId('no-timer')).toBeDisplayed()
        await expect(bar).toHaveText(expect.stringContaining('This week'))
    })

    it('shows a pointer cursor on clickable surfaces', async () => {
        await addTask('Pointer task')
        await openTask('Pointer task')
        const selectors = [
            '[data-testid="tab"]',
            '[data-testid="tab-close"]',
            '[data-testid="nav-inbox"]',
            '[data-testid="new-project"]',
            '[data-testid="collapse-sidebar"]',
            '[data-testid="task-row"]',
            '[data-testid="task-done"]',
            '[data-testid="task-start"]',
            '[data-testid="detail-project"]',
            '[data-testid="detail-close"]',
            '[data-testid="add-entry"]',
        ]
        const cursors = await browser.execute((list) =>
            list.map((s) => [s, getComputedStyle(document.querySelector(s)!).cursor]), selectors)
        expect(cursors).toEqual(selectors.map((s) => [s, 'pointer']))
    })
})
