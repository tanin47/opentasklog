import { $, $$, browser, expect } from '@wdio/globals'
import { addProject, addTask, byTestId, openDialog, openTask, resetApp, setInput, tab, taskRow } from '../pageobjects/app.ts'

const pad = (n: number) => String(n).padStart(2, '0')

function day(offset: number): string {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const weeksFromNow = (date: string) => {
    const now = new Date()
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
    const [y, m, d] = date.split('-').map(Number)
    return Math.floor((new Date(y, m - 1, d).getTime() - monday.getTime()) / (7 * 86400000))
}

async function showWeekOf(date: string) {
    const weeks = weeksFromNow(date)
    await byTestId('calendar-today').click()
    for (let i = 0; i < Math.abs(weeks); i++) await byTestId(weeks > 0 ? 'calendar-next' : 'calendar-prev').click()
    await expect($(`[data-testid="calendar-day"][data-date="${date}"]`)).toBeExisting()
}

async function addMeeting(title: string, date: string, start: string, end: string, project = '', repeat = '', until = '') {
    await byTestId('nav-calendar').click()
    await openDialog('new-meeting', 'meeting-dialog')
    await byTestId('meeting-title').setValue(title)
    if (project) await byTestId('meeting-project').selectByVisibleText(project)
    await setInput('meeting-date', date)
    await setInput('meeting-start', start)
    await setInput('meeting-end', end)
    if (repeat) await byTestId('meeting-repeat').selectByVisibleText(repeat)
    if (until) await setInput('meeting-repeat-until', until)
    await byTestId('meeting-save').click()
    await expect(byTestId('meeting-dialog')).not.toBeDisplayed()
    await expect(byTestId('detail-title')).toHaveValue(title)
}

const block = (title: string) => $(`[data-testid="calendar-block"][data-title="${title}"]`)
const blockOn = (date: string, title: string) =>
    $(`[data-testid="calendar-day"][data-date="${date}"] [data-testid="calendar-block"][data-title="${title}"]`)

async function openBlock(date: string, title: string) {
    await showWeekOf(date)
    await blockOn(date, title).click()
    await expect(byTestId('detail-title')).toHaveValue(title)
}

async function invoiceTask(title: string) {
    await byTestId('nav-invoices').click()
    await byTestId('new-invoice').click()
    await byTestId('invoice-editor').waitForDisplayed()
    await openDialog('add-tasks', 'task-picker')
    await $(`[data-testid="picker-task"][data-task-title="${title}"] input`).click()
    await byTestId('picker-add').click()
    await expect(byTestId('task-picker')).not.toBeExisting()
}

const itemQuantity = () => $$('[data-testid="invoice-item"]')[0].$('[data-testid="item-quantity"]')

describe('Calendar', () => {
    beforeEach(resetApp)

    it('repeats a meeting every week and lists only the next one', async () => {
        await addProject('Globex')
        await addMeeting('Standup', day(1), '10:00', '10:30', 'Globex', 'Weekly')
        await expect(byTestId('detail-repeat')).toHaveValue('weekly')

        await showWeekOf(day(1))
        await expect(blockOn(day(1), 'Standup')).toHaveAttribute('data-repeat', 'weekly')
        await showWeekOf(day(8))
        await expect(blockOn(day(8), 'Standup')).toHaveAttribute('data-status', 'upcoming')
        await expect(blockOn(day(8), 'Standup').$('[data-testid="calendar-block-time"]')).toHaveText(expect.stringMatching(/^10:00\s?AM – 10:30\s?AM$/))

        await $('[data-testid="nav-project-Globex"]').click()
        await expect($$('[data-testid="task-row"][data-task-title="Standup"]')).toBeElementsArrayOfSize(1)
        await expect(taskRow('Standup').$('[data-testid="task-repeat"]')).toBeExisting()
    })

    it('keeps adding meetings as the calendar moves ahead', async () => {
        await addMeeting('Retro', day(1), '15:00', '16:00', '', 'Weekly')
        await expect(byTestId('nav-inbox')).toHaveText(expect.stringMatching(/Inbox\s*1$/))
        await showWeekOf(day(1 + 7 * 12))
        await expect(blockOn(day(1 + 7 * 12), 'Retro')).toBeExisting()
    })

    it('stops repeating on the end date', async () => {
        await addMeeting('Sprint sync', day(1), '09:00', '09:30', '', 'Daily', day(3))
        await showWeekOf(day(3))
        await expect(blockOn(day(3), 'Sprint sync')).toBeExisting()
        await showWeekOf(day(4))
        await expect(blockOn(day(4), 'Sprint sync')).not.toBeExisting()
    })

    it('renames this and later meetings but not earlier ones', async () => {
        await addMeeting('Standup', day(1), '10:00', '10:30', '', 'Weekly')
        await openBlock(day(8), 'Standup')
        await byTestId('detail-title').setValue('Daily standup')
        await browser.keys('Enter')

        await showWeekOf(day(15))
        await expect(blockOn(day(15), 'Daily standup')).toBeExisting()
        await showWeekOf(day(1))
        await expect(blockOn(day(1), 'Standup')).toBeExisting()
    })

    it('stops repeating from a meeting onward', async () => {
        await addMeeting('Standup', day(1), '10:00', '10:30', '', 'Weekly')
        await openBlock(day(8), 'Standup')
        await byTestId('detail-repeat').selectByVisibleText('Never')
        await expect(byTestId('detail-repeat')).toHaveValue('')

        await showWeekOf(day(15))
        await expect(blockOn(day(15), 'Standup')).not.toBeExisting()
        await showWeekOf(day(8))
        await expect(blockOn(day(8), 'Standup')).not.toHaveAttribute('data-repeat')
        await showWeekOf(day(1))
        await expect(blockOn(day(1), 'Standup')).toHaveAttribute('data-repeat', 'weekly')
    })

    it('changes how often a meeting repeats from a meeting onward', async () => {
        await addMeeting('Standup', day(1), '10:00', '10:30', '', 'Weekly')
        await openBlock(day(8), 'Standup')
        await byTestId('detail-repeat-interval').setValue('2')
        await browser.keys('Tab')
        await expect(byTestId('detail-repeat-interval')).toHaveValue('2')

        await showWeekOf(day(15))
        await expect(blockOn(day(15), 'Standup')).not.toBeExisting()
        await showWeekOf(day(22))
        await expect(blockOn(day(22), 'Standup')).toBeExisting()
    })

    it('deletes one meeting or this and later ones', async () => {
        await addMeeting('Standup', day(1), '10:00', '10:30', '', 'Weekly')
        await openBlock(day(8), 'Standup')
        await byTestId('task-delete').click()
        await byTestId('task-delete-confirm').click()
        await expect(blockOn(day(8), 'Standup')).not.toBeExisting()
        await showWeekOf(day(15))
        await expect(blockOn(day(15), 'Standup')).toBeExisting()

        await openBlock(day(15), 'Standup')
        await byTestId('task-delete').click()
        await byTestId('task-delete-following').click()
        await expect(blockOn(day(15), 'Standup')).not.toBeExisting()
        await showWeekOf(day(22))
        await expect(blockOn(day(22), 'Standup')).not.toBeExisting()
        await showWeekOf(day(1))
        await expect(blockOn(day(1), 'Standup')).toBeExisting()
    })

    it('names its tab', async () => {
        await byTestId('nav-calendar').click()
        await expect(tab('Calendar')).toHaveAttribute('data-active', 'true')
    })

    it('adds a meeting that shows on the calendar and in the task list', async () => {
        await addProject('Globex')
        await addMeeting('Globex kickoff', day(1), '11:00', '12:30', 'Globex')

        await showWeekOf(day(1))
        const meeting = $(`[data-testid="calendar-day"][data-date="${day(1)}"] [data-testid="calendar-block"][data-title="Globex kickoff"]`)
        await expect(meeting).toHaveAttribute('data-kind', 'meeting')
        await expect(meeting).toHaveAttribute('data-status', 'upcoming')
        await expect(byTestId('detail-status')).toHaveText('Upcoming meeting')
        await expect(byTestId('detail-start')).not.toBeExisting()

        await $('[data-testid="nav-project-Globex"]').click()
        await expect(taskRow('Globex kickoff').$('[data-testid="task-meeting"]')).toHaveAttribute('data-status', 'upcoming')
        await expect(taskRow('Globex kickoff').$('[data-testid="task-start"]')).not.toBeExisting()
    })

    it("doesn't count an upcoming meeting's time", async () => {
        await addMeeting('Planning', day(1), '09:00', '10:00')
        await byTestId('nav-timesheet').click()
        await expect(byTestId('no-timesheet')).toBeDisplayed()
    })

    it('asks whether a past meeting happened, and bills it once it did', async () => {
        await addProject('Globex', '', '150')
        await addMeeting('Globex review', day(-1), '10:00', '11:30', 'Globex')
        await expect(byTestId('detail-status')).toHaveText('Did this happen?')
        await expect(byTestId('nav-calendar')).toHaveText(expect.stringContaining('1'))

        await byTestId('meeting-happened').click()
        await expect(byTestId('detail-status')).toHaveText('Meeting happened')
        await expect(byTestId('detail-total')).toHaveText('1:30:00')
        await expect(byTestId('nav-calendar')).toHaveText('Calendar')

        await byTestId('nav-timesheet').click()
        await expect($('[data-testid="timesheet-row"][data-title="Globex review"] [data-testid="timesheet-time"]')).toHaveText('1h 30m 00s')

        await invoiceTask('Globex review')
        await expect(itemQuantity()).toHaveText('1.5')

        await $$('[data-testid="invoice-item"]')[0].click()
        await byTestId('detail-meeting-time').click()
        await setInput('entry-end', `${day(-1)}T11:45`)
        await byTestId('entry-save').click()
        await expect(itemQuantity()).toHaveText('1.75')
    })

    it("cancels a meeting that didn't happen so it isn't billed", async () => {
        await addMeeting('No-show call', day(-1), '14:00', '15:00')
        await byTestId('meeting-cancel').click()
        await expect(byTestId('detail-status')).toHaveText('Meeting canceled')
        await expect(byTestId('detail-total')).toHaveText('0:00:00')

        await byTestId('nav-timesheet').click()
        await expect(byTestId('no-timesheet')).toBeDisplayed()

        await byTestId('nav-invoices').click()
        await byTestId('new-invoice').click()
        await openDialog('add-tasks', 'task-picker')
        await expect(byTestId('picker-empty')).toBeDisplayed()
        await browser.keys('Escape')

        await byTestId('nav-inbox').click()
        await byTestId('toggle-done').click()
        await openTask('No-show call')
        await expect(taskRow('No-show call').$('[data-testid="task-meeting"]')).toHaveAttribute('data-status', 'canceled')
        await byTestId('meeting-undo').click()
        await expect(byTestId('detail-status')).toHaveText('Did this happen?')
    })

    it('moves and resizes a meeting by dragging it', async () => {
        await addMeeting('Standup', day(1), '10:00', '11:00')
        await showWeekOf(day(1))
        await expect(block('Standup').$('[data-testid="calendar-block-time"]')).toHaveText(expect.stringMatching(/^10:00\s?AM – 11:00\s?AM$/))

        await browser.action('pointer')
            .move({ origin: await block('Standup').$('[data-testid="calendar-block-resize"]') })
            .down()
            .move({ x: 0, y: 20, origin: 'pointer', duration: 100 })
            .up()
            .perform()
        await expect(block('Standup').$('[data-testid="calendar-block-time"]')).toHaveText(expect.stringMatching(/^10:00\s?AM – 11:30\s?AM$/))

        await browser.action('pointer')
            .move({ origin: await block('Standup') })
            .down()
            .move({ x: 0, y: 40, origin: 'pointer', duration: 100 })
            .up()
            .perform()
        await expect(block('Standup').$('[data-testid="calendar-block-time"]')).toHaveText(expect.stringMatching(/^11:00\s?AM – 12:30\s?PM$/))
        await expect(byTestId('detail-meeting-time')).toHaveText(expect.stringMatching(/11:00\s?AM – 12:30\s?PM$/))
    })

    it('drags on empty space to start a new meeting', async () => {
        await byTestId('nav-calendar').click()
        await showWeekOf(day(1))
        const column = await $(`[data-testid="calendar-day"][data-date="${day(1)}"]`)
        await column.scrollIntoView({ block: 'center' })
        await browser.action('pointer')
            .move({ origin: column, x: 0, y: 0 })
            .down()
            .move({ x: 0, y: 40, origin: 'pointer', duration: 100 })
            .up()
            .perform()
        await expect(byTestId('meeting-dialog')).toBeDisplayed()
        await expect(byTestId('meeting-date')).toHaveValue(day(1))
        await expect(byTestId('meeting-start')).toHaveValue('12:00')
        await expect(byTestId('meeting-end')).toHaveValue('13:00')
    })

    it('joins nearby time from the same task and keeps short blocks from stacking', async () => {
        const track = async (title: string, ranges: [string, string][]) => {
            await openTask(title)
            for (const [start, end] of ranges) {
                await byTestId('add-entry').click()
                await setInput('entry-start', `${day(0)}T${start}`)
                await setInput('entry-end', `${day(0)}T${end}`)
                await byTestId('entry-save').click()
            }
        }
        await addTask('Write report')
        await addTask('Review PR')
        await track('Write report', [['09:00', '09:05'], ['09:10', '09:30'], ['09:40', '09:50'], ['11:00', '11:30'], ['13:00', '13:05']])
        await track('Review PR', [['13:10', '13:15']])

        await byTestId('nav-calendar').click()
        const blocks = $$(`[data-testid="calendar-day"][data-date="${day(0)}"] [data-testid="calendar-block"][data-title="Write report"]`)
        await expect(blocks).toBeElementsArrayOfSize(3)
        const joined = blocks[0]
        await expect(joined).toHaveAttribute('data-count', '3')
        await expect(joined.$('[data-testid="calendar-block-time"]')).toHaveText(expect.stringMatching(/^9:00\s?AM – 9:50\s?AM$/))
        await expect(joined.$('[data-testid="calendar-block-summary"]')).toHaveText('35m · 3 entries')
        await expect(blocks[1]).toHaveAttribute('data-count', '1')

        const review = $(`[data-testid="calendar-block"][data-title="Review PR"]`)
        const a = await blocks[2].getLocation()
        const b = await review.getLocation()
        expect(b.x).toBeGreaterThan(a.x)
    })

    it('shows tracked time and due tasks', async () => {
        await addTask('Write report')
        await openTask('Write report')
        await byTestId('add-entry').click()
        await setInput('entry-start', `${day(0)}T09:00`)
        await setInput('entry-end', `${day(0)}T10:00`)
        await byTestId('entry-save').click()
        await taskRow('Write report').click({ button: 'right' })
        await byTestId('task-menu-date-today').click()

        await byTestId('nav-calendar').click()
        const tracked = $(`[data-testid="calendar-day"][data-date="${day(0)}"] [data-testid="calendar-block"][data-title="Write report"]`)
        await expect(tracked).toHaveAttribute('data-status', 'tracked')
        await expect(tracked.$('[data-testid="calendar-block-resize"]')).not.toBeExisting()

        await expect(byTestId('task-detail')).not.toBeExisting()
        await tracked.scrollIntoView({ block: 'center' })
        await browser.action('pointer')
            .move({ origin: await tracked })
            .down()
            .move({ x: 0, y: 40, origin: 'pointer', duration: 100 })
            .up()
            .perform()
        await expect(tracked.$('[data-testid="calendar-block-time"]')).toHaveText(expect.stringMatching(/^9:00\s?AM – 10:00\s?AM$/))
        await expect(byTestId('detail-title')).toHaveValue('Write report')
        const due = $(`[data-testid="calendar-due"][data-date="${day(0)}"] [data-testid="calendar-due-task"][data-title="Write report"]`)
        await expect(due).toBeDisplayed()

        await browser.execute(() => document.querySelector('[data-testid="calendar-body"]')!.scrollIntoView({ block: 'end' }))
        await expect(due).not.toBeDisplayedInViewport()
        await expect($$('[data-testid="calendar-day-header"]')[0]).toBeDisplayedInViewport()
    })
})
