import { $$, browser, expect } from '@wdio/globals'
import { addProject, addTask, byTestId, deleteProjectInDialog, openDialog, openTask, resetApp, runningRows, setInput, taskRow, todayAt } from '../pageobjects/app.ts'

describe('Tasks and projects', () => {
    beforeEach(resetApp)

    it('adds a task without a project to the Inbox', async () => {
        await addTask('Renew domain names')
        await expect(byTestId('nav-inbox')).toHaveText(expect.stringContaining('1'))

        await expect(taskRow('Renew domain names').$('[data-testid="task-project"]')).not.toBeExisting()

        await byTestId('nav-all').click()
        await expect(taskRow('Renew domain names')).toBeDisplayed()
        await expect(taskRow('Renew domain names').$('[data-testid="task-project"] button')).toHaveText('No project')
    })

    it('adds a task to a project', async () => {
        await addProject('Acme Website', 'Acme Corp', '150')
        await expect(byTestId('view-title')).toHaveText('Acme Website')
        await addTask('Fix checkout bug')

        await byTestId('nav-inbox').click()
        await expect(taskRow('Fix checkout bug')).not.toBeExisting()

        await byTestId('nav-project-Acme Website').click()
        await expect(taskRow('Fix checkout bug')).toBeDisplayed()
    })

    it('moves an Inbox task to a project and back', async () => {
        await addProject('Globex API')
        await byTestId('nav-inbox').click()
        await addTask('Write proposal')

        await openTask('Write proposal')
        await expect(byTestId('detail-project').$('option=Globex API').$('span')).toExist()
        await byTestId('detail-project').selectByVisibleText('Globex API')
        await expect(taskRow('Write proposal')).not.toBeExisting()

        await byTestId('nav-project-Globex API').click()
        await openTask('Write proposal')
        await expect(byTestId('detail-project-color')).toBeDisplayed()
        await byTestId('detail-project').selectByVisibleText('No project')
        await expect(byTestId('detail-project-color')).not.toBeExisting()
        await byTestId('nav-inbox').click()
        await expect(taskRow('Write proposal')).toBeDisplayed()
    })

    it('changes the priority from the task list', async () => {
        await addTask('Pay invoices')
        await openTask('Pay invoices')
        await byTestId('detail-priority').selectByAttribute('value', '1')
        await byTestId('nav-all').click()
        await expect(byTestId('detail-title')).not.toBeExisting()

        const priority = taskRow('Pay invoices').$('[data-testid="task-priority"]')
        await priority.click()
        await priority.$('option[value="3"]').click()
        await expect(priority).toHaveAttribute('data-priority', '3')
        await expect(priority.$('button i.text-error')).toBeDisplayed()
        await expect(byTestId('detail-title')).not.toBeExisting()

        await priority.click()
        await priority.$('option[value="0"]').click()
        await expect(priority).not.toBeExisting()
    })

    it('changes the project from the task list', async () => {
        await addProject('Globex API')
        await addProject('Acme Website')
        await addTask('Write proposal')
        await byTestId('nav-all').click()

        const badge = () => taskRow('Write proposal').$('[data-testid="task-project"]')
        await expect(badge().$('button')).toHaveText('Acme Website')
        await badge().click()
        await badge().$('option=Globex API').click()
        await expect(badge().$('button')).toHaveText('Globex API')
        await expect(byTestId('detail-title')).not.toBeExisting()

        await badge().click()
        await badge().$('option=No project').click()
        await expect(badge().$('button')).toHaveText('No project')
        await byTestId('nav-inbox').click()
        await expect(taskRow('Write proposal')).toBeDisplayed()

        await byTestId('nav-all').click()
        await badge().click()
        await badge().$('option=Acme Website').click()
        await expect(badge().$('button')).toHaveText('Acme Website')
    })

    it('truncates a long title in the task list, wraps it in the task view, and renames the task', async () => {
        const long = 'Investigate why the nightly export to the accounting system sometimes drops entries near midnight and again on the first day of every month'
        await addTask(long)
        const rowTitle = taskRow(long).$('[data-testid="task-title"]')
        expect(await rowTitle.getProperty('scrollWidth')).toBeGreaterThan(await rowTitle.getProperty('clientWidth') as number)
        expect((await rowTitle.getSize()).height).toBe(24)
        expect((await rowTitle.getSize()).width).toBeGreaterThanOrEqual(96)
        await expect(rowTitle).toHaveAttribute('title', long)
        await openTask(long)
        const titleBox = byTestId('detail-title')
        expect(await titleBox.getProperty('scrollHeight')).toBeLessThanOrEqual(await titleBox.getProperty('clientHeight') as number)
        expect((await titleBox.getSize()).height).toBeGreaterThan(40)

        await titleBox.click()
        await browser.keys([process.platform === 'darwin' ? 'Meta' : 'Control', 'a'])
        await browser.keys('Renamed task')
        await browser.keys('Enter')
        await expect(titleBox).toHaveValue('Renamed task')
        await expect(taskRow('Renamed task')).toBeDisplayed()
    })

    it('completes a task', async () => {
        await addTask('Reply to accountant')
        await taskRow('Reply to accountant').$('[data-testid="task-done"]').click()
        await expect(byTestId('open-tasks')).toHaveText('No open tasks')

        await byTestId('toggle-done').click()
        await expect(byTestId('done-tasks')).toHaveText(expect.stringContaining('Reply to accountant'))
    })

    it('offers 24 project colors and saves the chosen one', async () => {
        await addProject('Acme Website')
        await openDialog('edit-project', 'project-dialog')
        await expect(byTestId('project-colors').$$('button')).toBeElementsArrayOfSize(24)
        await byTestId('project-colors').$('button[title="#db2777"]').click()
        await byTestId('project-save').click()
        await expect(byTestId('project-dialog')).not.toBeDisplayed()

        await openDialog('edit-project', 'project-dialog')
        await expect(byTestId('project-colors').$('button[title="#db2777"]')).toHaveElementClass('ring-2')
    })

    it('deleting a project moves its tasks to the Inbox', async () => {
        await addProject('Initech')
        await addTask('Audit report')

        await deleteProjectInDialog()

        await expect(byTestId('view-title')).toHaveText('Inbox')
        await expect(byTestId('nav-project-Initech')).not.toBeExisting()
        await expect(taskRow('Audit report')).toBeDisplayed()
    })

    it('deletes a task', async () => {
        await addTask('Temporary task')
        await openTask('Temporary task')
        await byTestId('task-delete').click()
        await byTestId('task-delete-confirm').click()
        await expect(taskRow('Temporary task')).not.toBeExisting()
        await expect(byTestId('task-detail')).not.toBeExisting()
    })

    it('keeps data after the window reloads', async () => {
        await addProject('Acme Website')
        await addTask('Persisted task')
        await browser.refresh()
        await byTestId('nav-project-Acme Website').click()
        await expect(taskRow('Persisted task')).toBeDisplayed()
    })
})

describe('Timer', () => {
    beforeEach(resetApp)

    it('starts and stops a timer', async () => {
        await addProject('Acme Website')
        await addTask('Fix checkout bug')

        await taskRow('Fix checkout bug').$('[data-testid="task-start"]').click()
        await expect(byTestId('running-task')).toHaveText('Fix checkout bug')
        await expect(byTestId('running-timer')).toHaveText(expect.stringContaining('Acme Website'))
        await expect(taskRow('Fix checkout bug')).toHaveAttribute('data-running', 'true')
        await expect(byTestId('running-clock')).toHaveText('0:00:02', { wait: 5000 })

        await byTestId('stop-running').click()
        await expect(byTestId('no-timer')).toBeDisplayed()
        await expect(runningRows()).toBeElementsArrayOfSize(0)

        await openTask('Fix checkout bug')
        await expect($$('[data-testid="entry-row"]')).toBeElementsArrayOfSize(1)
        await expect(byTestId('entry-range')).not.toHaveText(expect.stringContaining('now'))
        await expect(byTestId('entry-duration')).toHaveText(/^0:00:0[2-9]$/)
    })

    it('never shows a negative duration for a just-started entry', async () => {
        await addTask('Fresh entry')
        await openTask('Fresh entry')
        await taskRow('Fresh entry').$('[data-testid="task-start"]').click()
        await expect(byTestId('entry-duration')).toBeDisplayed()
        expect(await byTestId('entry-duration').getText()).toMatch(/^0:00:0\d$/)
    })

    it('runs only one timer at a time', async () => {
        await addTask('First task')
        await addTask('Second task')

        await taskRow('First task').$('[data-testid="task-start"]').click()
        await expect(byTestId('running-task')).toHaveText('First task')
        await taskRow('Second task').$('[data-testid="task-start"]').click()
        await expect(byTestId('running-task')).toHaveText('Second task')

        await expect(runningRows()).toBeElementsArrayOfSize(1)
        await expect(taskRow('Second task')).toHaveAttribute('data-running', 'true')

        await openTask('First task')
        await expect($$('[data-testid="entry-row"]')).toBeElementsArrayOfSize(1)
        await expect(byTestId('entry-range')).not.toHaveText(expect.stringContaining('now'))
    })

    it('switches an open task view to the task whose timer is started', async () => {
        await addTask('Running task')
        await addTask('Other task')

        await taskRow('Running task').$('[data-testid="task-start"]').click()
        await expect(byTestId('running-task')).toHaveText('Running task')
        await expect(byTestId('task-detail')).not.toBeExisting()
        await byTestId('stop-running').click()
        await expect(byTestId('no-timer')).toBeDisplayed()

        await openTask('Other task')
        await expect(byTestId('detail-title')).toHaveValue('Other task')
        await taskRow('Running task').$('[data-testid="task-start"]').click()
        await expect(byTestId('running-task')).toHaveText('Running task')
        await expect(byTestId('detail-title')).toHaveValue('Running task')
    })

    it('times a task without a project', async () => {
        await addTask('Admin work')
        await openTask('Admin work')
        await byTestId('detail-start').click()
        await expect(byTestId('running-task')).toHaveText('Admin work')
        await expect(byTestId('running-timer')).not.toHaveText(expect.stringContaining('·'))
        await expect(byTestId('entry-range')).toHaveText(expect.stringContaining('now'))
        await byTestId('detail-stop').click()
        await expect(byTestId('no-timer')).toBeDisplayed()
    })

    it('completing a running task stops its timer', async () => {
        await addTask('Quick fix')
        await taskRow('Quick fix').$('[data-testid="task-start"]').click()
        await expect(byTestId('running-task')).toHaveText('Quick fix')

        await taskRow('Quick fix').$('[data-testid="task-done"]').click()
        await expect(byTestId('no-timer')).toBeDisplayed()
    })
})

describe('Time entries', () => {
    beforeEach(resetApp)

    it('merges time that overlaps other time on the same task', async () => {
        await addTask('Homepage redesign')
        await openTask('Homepage redesign')
        for (const [start, end] of [[9, 11], [13, 14], [10, 12]]) {
            await byTestId('add-entry').click()
            await setInput('entry-start', todayAt(start, 0))
            await setInput('entry-end', todayAt(end, 0))
            await byTestId('entry-save').click()
        }
        await expect($$('[data-testid="entry-row"]')).toBeElementsArrayOfSize(2)
        await expect(byTestId('detail-total')).toHaveText('4:00:00')

        await $$('[data-testid="entry-row"]')[1].moveTo()
        await $$('[data-testid="entry-edit"]')[1].click()
        await setInput('entry-end', todayAt(13, 30))
        await byTestId('entry-save').click()
        await expect($$('[data-testid="entry-row"]')).toBeElementsArrayOfSize(1)
        await expect(byTestId('entry-duration')).toHaveText('5:00:00')
    })

    it('adds, edits and deletes time manually', async () => {
        await addProject('Acme Website')
        await addTask('Homepage redesign')
        await openTask('Homepage redesign')

        await byTestId('add-entry').click()
        await expect(byTestId('entry-start')).toHaveValue(expect.stringMatching(/T\d\d:\d\d$/))
        await expect(byTestId('entry-end')).toHaveValue(expect.stringMatching(/T\d\d:\d\d$/))
        await setInput('entry-start', todayAt(9, 0))
        await setInput('entry-end', todayAt(10, 30))
        await byTestId('entry-save').click()

        await expect(byTestId('entry-duration')).toHaveText('1:30:00')
        await expect(byTestId('detail-total')).toHaveText('1:30:00')
        await expect(byTestId('week-total')).toHaveText('1h 30m 00s')

        await byTestId('entry-row').moveTo()
        await byTestId('entry-edit').click()
        await setInput('entry-end', todayAt(8, 0))
        await expect(byTestId('entry-problem')).toHaveText('End must be after start')
        await expect(byTestId('entry-save')).toBeDisabled()

        await setInput('entry-end', todayAt(11, 0))
        await byTestId('entry-save').click()
        await expect(byTestId('entry-duration')).toHaveText('2:00:00')
        await expect(byTestId('week-total')).toHaveText('2h 00m 00s')

        await byTestId('entry-row').moveTo()
        await byTestId('entry-delete').click()
        await expect($$('[data-testid="entry-row"]')).toBeElementsArrayOfSize(0)
        await expect(byTestId('week-total')).toHaveText('0h 00m 00s')
    })

    it('keeps the seconds of a timed entry when editing it without changing the times', async () => {
        await addTask('Timed task')
        await openTask('Timed task')
        await byTestId('detail-start').click()
        await browser.pause(2100)
        await byTestId('detail-stop').click()
        const duration = await byTestId('entry-duration').getText()
        expect(duration).not.toBe('0:00:00')

        await byTestId('entry-row').moveTo()
        await byTestId('entry-edit').click()
        await expect(byTestId('entry-start')).toHaveValue(expect.stringMatching(/T\d\d:\d\d$/))
        await expect(byTestId('entry-problem')).not.toBeExisting()
        await byTestId('entry-save').click()
        await expect(byTestId('entry-duration')).toHaveText(duration)
    })
})
