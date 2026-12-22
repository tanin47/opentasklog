import * as fs from 'node:fs'
import * as path from 'node:path'
import { $, $$, browser, expect } from '@wdio/globals'
import { addProject, addTask, byTestId, openDialog, openTask, resetApp, setInput, tab, taskRow, todayAt } from '../pageobjects/app.ts'

async function trackTime(title: string, startHour: number, endHour: number, endMinute = 0) {
    await openTask(title)
    await byTestId('add-entry').click()
    await setInput('entry-start', todayAt(startHour, 0))
    await setInput('entry-end', todayAt(endHour, endMinute))
    await byTestId('entry-save').click()
    await expect(byTestId('entry-row')).toBeExisting()
}

async function completeTask(title: string) {
    await taskRow(title).$('[data-testid="task-done"]').click()
    await expect(byTestId('open-tasks')).not.toHaveText(expect.stringContaining(title))
}

async function showCompleted() {
    if (!(await byTestId('done-tasks').isExisting())) await byTestId('toggle-done').click()
    await byTestId('done-tasks').waitForDisplayed()
}

async function newInvoice() {
    await byTestId('nav-invoices').click()
    await byTestId('new-invoice').click()
    await byTestId('invoice-editor').waitForDisplayed()
}

async function importTasks(...titles: string[]) {
    await openDialog('add-tasks', 'task-picker')
    for (const title of titles) await $(`[data-testid="picker-task"][data-task-title="${title}"] input`).click()
    await byTestId('picker-add').click()
    await expect(byTestId('task-picker')).not.toBeExisting()
}

const items = () => $$('[data-testid="invoice-item"]')
const item = (index: number, field: string) => $$('[data-testid="invoice-item"]')[index].$(`[data-testid="${field}"]`)

async function setField(element: ReturnType<typeof $>, value: string) {
    await browser.execute((input, v) => {
        const el = input as unknown as HTMLInputElement
        el.value = v
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
    }, await element, value)
}

async function uploadLogo() {
    const input = byTestId('invoice-logo-input')
    await browser.execute((el) => (el as unknown as HTMLElement).classList.remove('hidden'), await input)
    await input.setValue(path.resolve('assets/icon.png'))
    await byTestId('invoice-logo').waitForDisplayed()
}

describe('Invoices', () => {
    beforeEach(resetApp)

    it('lists invoices and creates numbered invoices', async () => {
        await byTestId('nav-invoices').click()
        await expect(byTestId('view-title')).toHaveText('Invoices')
        await expect(byTestId('no-invoices')).toBeDisplayed()

        await byTestId('new-invoice').click()
        await expect(byTestId('invoice-number')).toHaveValue('INV-0001')
        await expect(tab('INV-0001')).toHaveAttribute('data-active', 'true')

        await tab('Invoices').click()
        await byTestId('new-invoice').click()
        await expect(byTestId('invoice-number')).toHaveValue('INV-0002')

        await tab('Invoices').click()
        await expect($$('[data-testid="invoice-row"]')).toBeElementsArrayOfSize(2)
        await expect(byTestId('nav-invoices')).toHaveText(expect.stringContaining('2'))
    })

    it('imports tasks as line items using tracked hours and the project rate', async () => {
        await addProject('Acme Website', 'Acme Corp', '150')
        await addTask('Homepage redesign')
        await addTask('Checkout bug')
        await addTask('Still open')
        await trackTime('Homepage redesign', 9, 10, 30)
        await completeTask('Homepage redesign')
        await completeTask('Checkout bug')

        await newInvoice()
        await openDialog('add-tasks', 'task-picker')
        await expect(byTestId('picker-remark')).toHaveText('Only completed tasks with tracked time and meetings that happened are listed. A task can be on more than one invoice.')
        await expect($('[data-testid="picker-task"][data-task-title="Still open"]')).not.toBeExisting()
        await expect($('[data-testid="picker-task"][data-task-title="Checkout bug"]')).not.toBeExisting()
        for (const title of ['Homepage redesign']) await $(`[data-testid="picker-task"][data-task-title="${title}"] input`).click()
        await byTestId('picker-add').click()
        await expect(byTestId('task-picker')).not.toBeExisting()

        await expect(items()).toBeElementsArrayOfSize(1)
        const today = new Date()
        const todayText = `${today.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${today.getFullYear()}`
        await expect(item(0, 'item-description')).toHaveText(`Homepage redesign (${todayText})`)
        await expect(item(0, 'item-quantity')).toHaveText('1.5')
        await expect(item(0, 'item-rate')).toHaveText('150.00')
        await expect(item(0, 'item-amount')).toHaveText('$225.00')
        await expect(byTestId('invoice-total')).toHaveText('$225.00')

        await openDialog('add-tasks', 'task-picker')
        await expect(byTestId('picker-empty')).toBeDisplayed()
        await browser.keys('Escape')
    })

    it('shows which invoice a task is on', async () => {
        await addProject('Acme Website', '', '100')
        await addTask('Invoiced task')
        await addTask('Other task')
        await trackTime('Invoiced task', 9, 10)
        await completeTask('Invoiced task')
        await trackTime('Other task', 9, 10)
        await completeTask('Other task')
        await newInvoice()
        await importTasks('Invoiced task')

        await tab('Acme Website').click()
        await showCompleted()
        await expect(taskRow('Invoiced task').$('[data-testid="task-invoice"]')).toHaveText('INV-0001')
        await expect(taskRow('Other task').$('[data-testid="task-invoice"]')).not.toBeExisting()

        await openTask('Other task')
        await expect(byTestId('detail-invoice-none')).toHaveText('Not invoiced')
        await openTask('Invoiced task')
        await expect(byTestId('detail-invoice')).toHaveText('INV-0001')

        await byTestId('detail-invoice').click()
        await expect(tab('INV-0001')).toHaveAttribute('data-active', 'true')

        await tab('Acme Website').click()
        await showCompleted()
        await taskRow('Invoiced task').$('[data-testid="task-invoice"]').click()
        await expect(byTestId('invoice-editor')).toBeDisplayed()

        await item(0, 'item-task').click()
        await expect(tab('INV-0001')).toHaveAttribute('data-active', 'true')
        await expect(byTestId('detail-title')).toHaveValue('Invoiced task')
        await browser.keys('Escape')
        await expect(byTestId('detail-title')).not.toBeExisting()

        await item(0, 'item-description').click()
        await expect(byTestId('invoice-editor')).toBeDisplayed()
        await expect(byTestId('detail-title')).toHaveValue('Invoiced task')
        await expect(byTestId('entry-row')).toBeExisting()
    })

    it('puts a task on more than one invoice', async () => {
        await addProject('Acme Website', '', '100')
        await addTask('Shared task')
        await trackTime('Shared task', 9, 10)
        await completeTask('Shared task')
        await newInvoice()
        await importTasks('Shared task')
        await expect(item(0, 'item-other-invoices')).not.toBeExisting()

        await newInvoice()
        await openDialog('add-tasks', 'task-picker')
        await expect($('[data-testid="picker-task"][data-task-title="Shared task"] [data-testid="picker-task-invoices"]')).toHaveText('INV-0001')
        await $('[data-testid="picker-task"][data-task-title="Shared task"] input').click()
        await byTestId('picker-add').click()
        await expect(byTestId('task-picker')).not.toBeExisting()

        await expect(item(0, 'item-other-invoices')).toHaveText(expect.stringMatching(/^Also on\s+INV-0001$/))
        await openDialog('add-tasks', 'task-picker')
        await expect(byTestId('picker-empty')).toBeDisplayed()
        await browser.keys('Escape')
        await expect(byTestId('task-picker')).not.toBeExisting()

        await item(0, 'item-other-invoice').click()
        await expect(tab('INV-0001')).toHaveAttribute('data-active', 'true')
        await expect(item(0, 'item-other-invoices')).toHaveText(expect.stringMatching(/^Also on\s+INV-0002$/))

        await tab('Acme Website').click()
        await showCompleted()
        await expect(taskRow('Shared task').$('[data-testid="task-invoice"]')).toHaveText('2 invoices')
        await openTask('Shared task')
        await expect($$('[data-testid="detail-invoice"]')).toBeElementsArrayOfSize(2)
        await $$('[data-testid="detail-invoice"]')[1].click()
        await expect(tab('INV-0002')).toHaveAttribute('data-active', 'true')
    })

    it('keeps a line item from a task in sync with the task and locks it', async () => {
        const date = (offset: number) => {
            const d = new Date()
            d.setDate(d.getDate() + offset)
            return d
        }
        const input = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        const full = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        const monthDay = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

        await addProject('Acme Website', '', '100')
        await addTask('Design work')
        await trackTime('Design work', 9, 10)
        await completeTask('Design work')
        await newInvoice()
        await importTasks('Design work')
        await expect(item(0, 'item-description')).toHaveText(`Design work (${full(date(0))})`)
        await expect(item(0, 'item-quantity')).toHaveText('1')
        await expect(item(0, 'item-amount')).toHaveText('$100.00')
        for (const field of ['item-description', 'item-quantity', 'item-rate']) {
            expect(await item(0, field).getTagName()).toBe('span')
        }

        await item(0, 'item-description').click()
        await byTestId('add-entry').click()
        await setInput('entry-start', `${input(date(-3))}T09:00`)
        await setInput('entry-end', `${input(date(-3))}T10:30`)
        await byTestId('entry-save').click()
        await expect($$('[data-testid="entry-row"]')).toBeElementsArrayOfSize(2)
        await byTestId('detail-title').click()
        await browser.keys([process.platform === 'darwin' ? 'Meta' : 'Control', 'a'])
        await browser.keys('Homepage design')
        await browser.keys('Enter')

        await expect(tab('INV-0001')).toHaveAttribute('data-active', 'true')
        const range = new RegExp(`^Homepage design \\(${monthDay(date(-3))}(, \\d{4})? – .+, \\d{4}\\)$`)
        await expect(item(0, 'item-description')).toHaveText(expect.stringMatching(range))
        await expect(item(0, 'item-quantity')).toHaveText('2.5')
        await expect(byTestId('invoice-total')).toHaveText('$250.00')

        await $$('[data-testid="entry-row"]')[1].moveTo()
        await $$('[data-testid="entry-row"]')[1].$('[data-testid="entry-delete"]').click()
        await expect($$('[data-testid="entry-row"]')).toBeElementsArrayOfSize(1)

        await expect(item(0, 'item-description')).toHaveText(`Homepage design (${full(date(0))})`)
        await expect(item(0, 'item-quantity')).toHaveText('1')
        await expect(byTestId('invoice-total')).toHaveText('$100.00')
    })

    it('truncates a long line item description', async () => {
        const title = 'Rebuild the checkout flow '.repeat(20).trim()
        await addTask(title)
        await trackTime(title, 9, 10)
        await completeTask(title)
        await newInvoice()
        await importTasks(title)

        const description = item(0, 'item-description')
        expect(await description.getProperty('scrollWidth')).toBeGreaterThan(await description.getProperty('clientWidth') as number)
        expect((await item(0, 'item-amount').getLocation()).x + (await item(0, 'item-amount').getSize()).width)
            .toBeLessThanOrEqual((await byTestId('invoice-editor').getLocation()).x + (await byTestId('invoice-editor').getSize()).width)
        await expect(description).toHaveAttribute('title', expect.stringContaining(title))
    })

    it('edits line items', async () => {
        await newInvoice()
        await byTestId('add-item').click()
        await setField(item(0, 'item-description'), 'Homepage design')
        await setField(item(0, 'item-quantity'), '3.25')
        await setField(item(0, 'item-rate'), '$1,200.50')
        await expect(item(0, 'item-amount')).toHaveText('$3,901.63')
        await expect(item(0, 'item-rate')).toHaveValue('1200.50')
        await expect(byTestId('invoice-total')).toHaveText('$3,901.63')

        await byTestId('add-item').click()
        await expect(items()).toBeElementsArrayOfSize(2)
        await setField(item(1, 'item-description'), 'Discount')
        await setField(item(1, 'item-rate'), '-101.625')
        await expect(byTestId('invoice-total')).toHaveText('$3,800.00')
        await expect(item(1, 'item-amount')).toHaveText('-$101.63')
        await byTestId('nav-invoices').click()
        await expect(byTestId('invoice-row-total')).toHaveText('$3,800.00')
        await tab('INV-0001').click()
        await byTestId('invoice-editor').waitForDisplayed()

        await browser.refresh()
        await byTestId('invoice-editor').waitForDisplayed()
        await expect(item(0, 'item-description')).toHaveValue('Homepage design')
        await expect(item(0, 'item-quantity')).toHaveValue('3.25')
        await expect(byTestId('invoice-total')).toHaveText('$3,800.00')

        await $$('[data-testid="invoice-item"]')[1].moveTo()
        await item(1, 'item-delete').click()
        await expect(items()).toBeElementsArrayOfSize(1)
        await expect(byTestId('invoice-total')).toHaveText('$3,901.63')
    })

    it('keeps up to 6 decimal places in units and rates, and rounds amounts to cents', async () => {
        await newInvoice()
        await byTestId('add-item').click()
        await setField(item(0, 'item-rate'), '100')
        await setField(item(0, 'item-quantity'), '1.234567')
        await expect(item(0, 'item-quantity')).toHaveValue('1.234567')
        await expect(item(0, 'item-amount')).toHaveText('$123.46')
        await setField(item(0, 'item-rate'), '0.1234567')
        await expect(item(0, 'item-rate')).toHaveValue('0.123457')
        await expect(item(0, 'item-amount')).toHaveText('$0.15')
        await expect(byTestId('invoice-total')).toHaveText('$0.15')
        await setField(item(0, 'item-rate'), '100')
        await expect(item(0, 'item-rate')).toHaveValue('100.00')
        await setField(item(0, 'item-quantity'), '0.0000004')
        await expect(item(0, 'item-quantity')).toHaveValue('0')
        await setField(item(0, 'item-quantity'), '2.1234567')
        await expect(item(0, 'item-quantity')).toHaveValue('2.123457')

        await browser.refresh()
        await byTestId('invoice-editor').waitForDisplayed()
        await expect(item(0, 'item-quantity')).toHaveValue('2.123457')
    })

    it('reverts invalid line item numbers', async () => {
        await newInvoice()
        await byTestId('add-item').click()
        await setField(item(0, 'item-quantity'), 'abc')
        await expect(item(0, 'item-quantity')).toHaveValue('1')
        await setField(item(0, 'item-rate'), 'x')
        await expect(item(0, 'item-rate')).toHaveValue('0.00')
    })

    it('edits invoice details', async () => {
        await newInvoice()
        await setField(byTestId('invoice-number'), 'ACME-7')
        await setField(byTestId('invoice-to-name'), 'Acme Corp')
        await setField(byTestId('invoice-issue-date'), '2026-11-01')
        await setField(byTestId('invoice-due-date'), '2026-12-01')
        await expect(tab('ACME-7')).toBeDisplayed()

        await byTestId('nav-invoices').click()
        const row = $('[data-testid="invoice-row"][data-invoice="ACME-7"]')
        await expect(row).toHaveText(expect.stringContaining('Acme Corp'))
        await expect(row).toHaveText(expect.stringContaining('Nov 1, 2026'))
        await expect(row).toHaveText(expect.stringContaining('Dec 1, 2026'))

        await byTestId('new-invoice').click()
        await expect(byTestId('invoice-number')).toHaveValue('INV-0008')
    })

    it('saves from, to and PO number, and reuses the last from details', async () => {
        await newInvoice()
        const fields: [string, string][] = [
            ['invoice-from-name', 'Jane Freelancer'],
            ['invoice-from-email', 'jane@example.com'],
            ['invoice-from-phone', '+1 555 0100'],
            ['invoice-from-address', '1 Main St\nSpringfield'],
            ['invoice-to-name', 'Acme Corp'],
            ['invoice-to-email', 'ap@acme.test'],
            ['invoice-to-phone', '+1 555 0199'],
            ['invoice-to-address', '99 Market St\nMetropolis'],
            ['invoice-po-number', 'PO-4521'],
        ]
        for (const [id, value] of fields) await setField(byTestId(id), value)

        await browser.refresh()
        await byTestId('invoice-editor').waitForDisplayed()
        for (const [id, value] of fields) await expect(byTestId(id)).toHaveValue(value)

        await byTestId('nav-invoices').click()
        await byTestId('new-invoice').click()
        await expect(byTestId('invoice-number')).toHaveValue('INV-0002')
        await expect(byTestId('invoice-from-name')).toHaveValue('Jane Freelancer')
        await expect(byTestId('invoice-from-address')).toHaveValue('1 Main St\nSpringfield')
        await expect(byTestId('invoice-to-name')).toHaveValue('')
        await expect(byTestId('invoice-po-number')).toHaveValue('')
    })

    it('fills from and to with deduplicated values from past invoices', async () => {
        const createWithTo = async (name: string, email: string, issueDate: string) => {
            await newInvoice()
            await setField(byTestId('invoice-from-name'), 'Jane Freelancer')
            await setField(byTestId('invoice-to-name'), name)
            await setField(byTestId('invoice-to-email'), email)
            await setField(byTestId('invoice-issue-date'), issueDate)
        }
        await createWithTo('Acme Corp', 'ap@acme.test', '2026-10-01')
        await createWithTo('Acme Corp', 'ap@acme.test', '2026-11-01')
        await createWithTo('Beta LLC', 'billing@beta.test', '2026-09-01')

        await newInvoice()
        await expect(byTestId('invoice-number')).toHaveValue('INV-0004')
        await byTestId('invoice-to-past').click()
        const options = $$('[data-testid="past-party"]')
        await expect(options).toBeElementsArrayOfSize(2)
        await expect(options[0]).toHaveText(expect.stringContaining('Acme Corp'))
        await expect(options[0].$('[data-testid="past-party-source"]')).toHaveText(expect.stringContaining('INV-0002'))
        await expect(options[0].$('[data-testid="past-party-source"]')).toHaveText(expect.stringContaining('Nov 1, 2026'))
        await expect(options[1]).toHaveText(expect.stringContaining('Beta LLC'))
        await expect(options[1].$('[data-testid="past-party-source"]')).toHaveText(expect.stringContaining('INV-0003'))

        await options[1].click()
        await expect(byTestId('past-parties')).not.toBeExisting()
        await expect(byTestId('invoice-to-name')).toHaveValue('Beta LLC')
        await expect(byTestId('invoice-to-email')).toHaveValue('billing@beta.test')

        await browser.refresh()
        await byTestId('invoice-editor').waitForDisplayed()
        await expect(byTestId('invoice-to-name')).toHaveValue('Beta LLC')

        await byTestId('invoice-from-past').click()
        await expect($$('[data-testid="past-party"]')).toBeElementsArrayOfSize(1)
        await byTestId('invoice-notes').click()
        await expect(byTestId('past-parties')).not.toBeExisting()
    })

    it('shows no past values on the first invoice', async () => {
        await newInvoice()
        await byTestId('invoice-to-past').click()
        await expect(byTestId('no-past-parties')).toBeDisplayed()
    })

    it('adds, reuses and removes the from logo', async () => {
        await newInvoice()
        await expect(byTestId('invoice-logo')).not.toBeExisting()
        await uploadLogo()
        await expect(byTestId('invoice-logo')).toBeDisplayed()
        await expect(byTestId('invoice-logo')).toHaveAttribute('src', expect.stringMatching(/^data:image\/png;base64,/))

        await browser.refresh()
        await byTestId('invoice-editor').waitForDisplayed()
        await expect(byTestId('invoice-logo')).toBeDisplayed()

        await byTestId('nav-invoices').click()
        await byTestId('new-invoice').click()
        await expect(byTestId('invoice-number')).toHaveValue('INV-0002')
        await expect(byTestId('invoice-logo')).toBeDisplayed()

        await byTestId('invoice-logo-remove').click()
        await expect(byTestId('invoice-logo')).not.toBeExisting()
        await expect(byTestId('invoice-logo-add')).toBeDisplayed()

        await byTestId('invoice-from-past').click()
        await $('[data-testid="past-party"]').click()
        await expect(byTestId('invoice-logo')).toBeDisplayed()
    })

    it('generates the invoice PDF', async () => {
        const file = path.resolve('test/data/invoice-e2e.pdf')
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.rmSync(file, { force: true })
        await browser.electron.execute((_electron, f) => {
            (globalThis as unknown as { opentasklogTest: { pdf: { path: string } } }).opentasklogTest.pdf.path = f
        }, file)

        await newInvoice()
        await uploadLogo()
        await setField(byTestId('invoice-from-name'), 'Jane Freelancer')
        await setField(byTestId('invoice-to-name'), 'Acme Corp')
        await setField(byTestId('invoice-po-number'), 'PO-4521')
        await byTestId('add-item').click()
        await setField(item(0, 'item-description'), 'Consulting')
        await byTestId('invoice-notes').click()
        await setField(byTestId('invoice-notes'), 'Thank you for your business')
        await byTestId('invoice-pdf').click()

        await browser.waitUntil(() => fs.existsSync(file) && fs.statSync(file).size > 0, { timeoutMsg: 'PDF was not written' })
        await expect(byTestId('invoice-pdf')).toBeEnabled()
        const pdf = fs.readFileSync(file)
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
        expect(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)?.length).toBe(1)
    })

    it('deletes an invoice and frees its tasks', async () => {
        await addProject('Acme Website', '', '100')
        await addTask('Billed task')
        await trackTime('Billed task', 9, 10)
        await completeTask('Billed task')
        await newInvoice()
        await importTasks('Billed task')

        await byTestId('invoice-delete').click()
        await byTestId('invoice-delete-confirm').click()
        await expect(tab('INV-0001')).not.toBeExisting()

        await byTestId('nav-invoices').click()
        await expect(byTestId('no-invoices')).toBeDisplayed()

        await byTestId('nav-project-Acme Website').click()
        await showCompleted()
        await expect(taskRow('Billed task').$('[data-testid="task-invoice"]')).not.toBeExisting()

        await newInvoice()
        await byTestId('add-tasks').click()
        await expect($('[data-testid="picker-task"][data-task-title="Billed task"]')).toBeDisplayed()
    })

    it('keeps the line item when its task is deleted', async () => {
        await addTask('Deleted later')
        await trackTime('Deleted later', 9, 10)
        await completeTask('Deleted later')
        await newInvoice()
        await importTasks('Deleted later')

        await byTestId('nav-inbox').click()
        await showCompleted()
        await openTask('Deleted later')
        await byTestId('task-delete').click()
        await byTestId('task-delete-confirm').click()

        await tab('INV-0001').click()
        await expect(item(0, 'item-description')).toHaveText(expect.stringContaining('Deleted later'))
        await expect(item(0, 'item-task')).toBeDisabled()
    })

    it('adds the date range of the tracked time to imported line items', async () => {
        const descriptions = await browser.electron.execute(() => {
            type Api = {
                createTask(title: string, projectId: string | null): string
                addEntry(taskId: string, startedAt: number, endedAt: number): string
                updateTask(id: string, patch: { done: boolean }): void
                createInvoice(issueDate: string, dueDate: string | null): string
                addTasksToInvoice(invoiceId: string, taskIds: string[]): void
                getInvoice(id: string): { items: { description: string }[] }
            }
            const api = (globalThis as unknown as { opentasklogTest: { api: Api } }).opentasklogTest.api
            const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).getTime()
            const task = (title: string, entries: [number, number][]) => {
                const id = api.createTask(title, null)
                for (const [start, end] of entries) api.addEntry(id, start, end)
                api.updateTask(id, { done: true })
                return id
            }
            const ids = [
                task('Same day', [[at(2026, 3, 5, 9), at(2026, 3, 5, 10)], [at(2026, 3, 5, 14), at(2026, 3, 5, 16)]]),
                task('Same month', [[at(2026, 3, 5, 9), at(2026, 3, 5, 10)], [at(2026, 3, 2, 9), at(2026, 3, 2, 10)]]),
                task('Across months', [[at(2026, 2, 27, 9), at(2026, 2, 27, 10)], [at(2026, 3, 2, 9), at(2026, 3, 2, 10)]]),
                task('Across years', [[at(2025, 12, 30, 9), at(2025, 12, 30, 10)], [at(2026, 1, 2, 9), at(2026, 1, 2, 10)]]),
                task('Past midnight', [[at(2026, 3, 5, 23), at(2026, 3, 6, 1)]]),
                task('No time', []),
            ]
            const invoice = api.createInvoice('2026-03-10', null)
            api.addTasksToInvoice(invoice, ids)
            return api.getInvoice(invoice).items.map((i) => i.description)
        })
        expect(descriptions).toEqual([
            'Same day (Mar 5, 2026)',
            'Same month (Mar 2 – 5, 2026)',
            'Across months (Feb 27 – Mar 2, 2026)',
            'Across years (Dec 30, 2025 – Jan 2, 2026)',
            'Past midnight (Mar 5 – 6, 2026)',
            'No time',
        ])
    })

    it('refuses to import tasks that are not completed', async () => {
        const result = await browser.electron.execute(() => {
            type Api = {
                createTask(title: string, projectId: string | null): string
                createInvoice(issueDate: string, dueDate: string | null): string
                addTasksToInvoice(invoiceId: string, taskIds: string[]): void
                getInvoice(id: string): { items: unknown[] }
            }
            const api = (globalThis as unknown as { opentasklogTest: { api: Api } }).opentasklogTest.api
            const invoice = api.createInvoice('2026-03-10', null)
            let error = ''
            try {
                api.addTasksToInvoice(invoice, [api.createTask('Open task', null)])
            } catch (e) {
                error = (e as Error).message
            }
            return { error, count: api.getInvoice(invoice).items.length }
        })
        expect(result).toEqual({ error: '"Open task" isn\'t completed', count: 0 })
    })
})
