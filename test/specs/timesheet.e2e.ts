import { $, $$, expect } from '@wdio/globals'
import { addProject, addTask, byTestId, openDialog, openTask, resetApp, setInput, tab, taskRow, todayAt } from '../pageobjects/app.ts'

async function trackTime(title: string, startHour: number, endHour: number, endMinute = 0, dayOffset = 0) {
    await openTask(title)
    const count = (await $$('[data-testid="entry-row"]')).length
    await byTestId('add-entry').click()
    await setInput('entry-start', `${day(dayOffset)}T${todayAt(startHour, 0).split('T')[1]}`)
    await setInput('entry-end', `${day(dayOffset)}T${todayAt(endHour, endMinute).split('T')[1]}`)
    await byTestId('entry-save').click()
    await expect($$('[data-testid="entry-row"]')).toBeElementsArrayOfSize(count + 1)
}

const fullDate = (offset: number) => {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

async function completeTask(title: string) {
    await taskRow(title).$('[data-testid="task-done"]').click()
    await expect(byTestId('open-tasks')).not.toHaveText(expect.stringContaining(title))
}

async function invoiceTasks(...titles: string[]) {
    await byTestId('nav-invoices').click()
    await byTestId('new-invoice').click()
    await byTestId('invoice-editor').waitForDisplayed()
    await openDialog('add-tasks', 'task-picker')
    for (const title of titles) await $(`[data-testid="picker-task"][data-task-title="${title}"] input`).click()
    await byTestId('picker-add').click()
    await expect(byTestId('task-picker')).not.toBeExisting()
}

function day(offset: number): string {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const row = (title: string) => $(`[data-testid="timesheet-row"][data-title="${title}"]`)

describe('Timesheet', () => {
    beforeEach(resetApp)

    it('lists tasks with tracked time and their total time spent', async () => {
        await addProject('Acme Website')
        await addTask('Homepage redesign')
        await addTask('Checkout bug')
        await addTask('Untracked')
        await trackTime('Homepage redesign', 9, 10, 30)
        await trackTime('Checkout bug', 11, 11, 15)

        await byTestId('nav-timesheet').click()
        await expect(byTestId('view-title')).toHaveText('Timesheet')
        expect(await $$('[data-testid="timesheet-row"]').map((r) => r.getAttribute('data-title'))).toEqual([
            'Homepage redesign',
            'Checkout bug',
        ])
        await expect(row('Homepage redesign').$('[data-testid="timesheet-time"]')).toHaveText('1h 30m 00s')
        await expect(row('Checkout bug').$('[data-testid="timesheet-time"]')).toHaveText('0h 15m 00s')
        await expect(byTestId('timesheet-total')).toHaveText('1h 45m 00s')

        await row('Checkout bug').$('[data-testid="timesheet-task"]').click()
        await expect(byTestId('detail-title')).toHaveValue('Checkout bug')
    })

    it('shows which invoices a task is on', async () => {
        await addProject('Acme Website', '', '100')
        await addTask('Shared task')
        await addTask('Single task')
        await addTask('Not invoiced')
        await trackTime('Shared task', 9, 10)
        await completeTask('Shared task')
        await trackTime('Single task', 10, 11)
        await completeTask('Single task')
        await tab('Acme Website').click()
        await trackTime('Not invoiced', 11, 12)
        await invoiceTasks('Shared task', 'Single task')
        await invoiceTasks('Shared task')

        await byTestId('nav-timesheet').click()
        await expect(row('Not invoiced').$('[data-testid="timesheet-invoice"]')).not.toBeExisting()
        await expect(row('Single task').$('[data-testid="timesheet-invoice"]')).toHaveText('INV-0001')
        await expect(row('Single task').$('[data-testid="timesheet-invoice"]')).not.toHaveAttribute('title')
        const shared = row('Shared task').$('[data-testid="timesheet-invoice"]')
        await expect(shared.$('[data-testid="timesheet-invoice-link"]')).toHaveText('INV-0001')
        await expect(shared.$('[data-testid="timesheet-invoice-more"]')).toHaveText('+1')
        await expect(shared).toHaveAttribute('title', 'Also on INV-0002')

        await row('Single task').$('[data-testid="timesheet-invoice-link"]').click()
        await expect(tab('INV-0001')).toHaveAttribute('data-active', 'true')
        await expect(byTestId('invoice-editor')).toBeDisplayed()
    })

    it('lists tasks not on an invoice first, then by due date with the latest first', async () => {
        await addProject('Acme Website', '', '100')
        for (const title of ['Invoiced soon', 'Invoiced later', 'Open later', 'Open undated', 'Open soon']) await addTask(title)
        const due: Record<string, number> = { 'Invoiced soon': 1, 'Invoiced later': 3, 'Open later': 5, 'Open soon': 2 }
        for (const [index, title] of ['Invoiced soon', 'Invoiced later', 'Open later', 'Open undated', 'Open soon'].entries()) {
            await trackTime(title, 9 + index, 10 + index)
            if (title in due) await setInput('detail-due-date', day(due[title]))
        }
        await completeTask('Invoiced soon')
        await completeTask('Invoiced later')
        await invoiceTasks('Invoiced soon', 'Invoiced later')

        await byTestId('nav-timesheet').click()
        expect(await $$('[data-testid="timesheet-row"]').map((r) => r.getAttribute('data-title'))).toEqual([
            'Open later',
            'Open soon',
            'Open undated',
            'Invoiced later',
            'Invoiced soon',
        ])
    })

    it('shows the dates the time was tracked on', async () => {
        await addTask('One day')
        await addTask('Several days')
        await trackTime('One day', 9, 10)
        await trackTime('One day', 13, 14)
        await trackTime('Several days', 9, 10, 0, -3)
        await trackTime('Several days', 11, 12)

        await byTestId('nav-timesheet').click()
        await expect(row('One day').$('[data-testid="timesheet-dates"]')).toHaveText(fullDate(0))
        const start = fullDate(-3).split(',')[0]
        await expect(row('Several days').$('[data-testid="timesheet-dates"]')).toHaveText(expect.stringMatching(new RegExp(`^${start}(, \\d{4})? – .+, \\d{4}$`)))
    })

    it('shows an empty timesheet when no time is tracked', async () => {
        await addTask('Untracked')
        await byTestId('nav-timesheet').click()
        await expect(byTestId('no-timesheet')).toBeDisplayed()
    })
})
