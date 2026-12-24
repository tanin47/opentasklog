import { $, $$, browser, expect } from '@wdio/globals'

export const byTestId = (id: string) => $(`[data-testid="${id}"]`)

export async function resetApp() {
    await browser.electron.execute(() => (globalThis as unknown as { opentasklogTest: { reset: () => void } }).opentasklogTest.reset())
    await browser.execute(() => localStorage.clear())
    await browser.refresh()
    await byTestId('nav-inbox').waitForDisplayed()
}

export async function addTask(title: string) {
    await byTestId('new-task').setValue(title)
    await browser.keys('Enter')
    await taskRow(title).waitForDisplayed()
}

export async function waitForAnimations() {
    await browser.waitUntil(
        () =>
            browser.execute(() =>
                [...document.querySelectorAll('dialog[open]')]
                    .flatMap((d) => d.getAnimations({ subtree: true }))
                    .every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity),
            ),
        { timeout: 5000, timeoutMsg: 'animations did not finish' },
    )
}

export async function openDialog(triggerTestId: string, dialogTestId: string) {
    await byTestId(triggerTestId).click()
    await byTestId(dialogTestId).waitForDisplayed()
    await waitForAnimations()
}

export async function closeSettings() {
    await byTestId('settings-close').click()
    await expect(byTestId('settings-dialog')).not.toBeDisplayed()
}

export async function openSettings(tab: 'general' | 'backup' | 'calendar' | 'invoicing' | 'appearance') {
    await openDialog('open-settings', 'settings-dialog')
    await byTestId(`settings-tab-${tab}`).click()
    await expect(byTestId(`settings-tab-${tab}`)).toHaveElementClass('tab-active')
}

export async function deleteProjectInDialog() {
    await openDialog('edit-project', 'project-dialog')
    await byTestId('project-delete').click()
    await byTestId('project-delete-confirm').waitForDisplayed()
    await byTestId('project-delete-confirm').click()
}

export async function addProject(name: string, client = '', rate = '') {
    await openDialog('new-project', 'project-dialog')
    await byTestId('project-name').setValue(name)
    if (client) await byTestId('project-client').setValue(client)
    if (rate) await byTestId('project-rate').setValue(rate)
    await byTestId('project-save').click()
    await expect(byTestId('project-dialog')).not.toBeDisplayed()
    await expect(byTestId('view-title')).toHaveText(name)
}

export const tab = (name: string) => $(`[data-testid="tab"][data-tab="${name}"]`)

export const tabNames = () =>
    browser.execute(() => [...document.querySelectorAll('[data-testid="tab"]')].map((t) => t.getAttribute('data-tab')))

export const taskRow = (title: string) => $(`[data-testid="task-row"][data-task-title="${title}"]`)

export const runningRows = () => $$('[data-testid="task-row"][data-running="true"]')

export async function openTask(title: string) {
    await taskRow(title).$('[data-testid="task-title"]').click()
    await expect(byTestId('detail-title')).toHaveValue(title)
}

export async function setInput(testId: string, value: string) {
    const el = await byTestId(testId)
    await browser.execute((input, v) => {
        (input as unknown as HTMLInputElement).value = v
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
    }, el, value)
}

export function todayAt(hours: number, minutes: number): string {
    const d = new Date()
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hours)}:${pad(minutes)}`
}
