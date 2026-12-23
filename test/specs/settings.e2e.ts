import { expect } from '@wdio/globals'
import { byTestId, closeSettings, openDialog, openSettings, resetApp } from '../pageobjects/app.ts'

describe('Settings', () => {
    beforeEach(resetApp)

    it('shows Backup and Invoicing in tabs', async () => {
        await openDialog('open-settings', 'settings-dialog')
        await expect(byTestId('settings-tab-general')).toHaveElementClass('tab-active')
        await expect(byTestId('general-box')).toBeDisplayed()
        await byTestId('settings-tab-backup').click()
        await expect(byTestId('settings-tab-backup')).toHaveElementClass('tab-active')
        await expect(byTestId('backup-box')).toBeDisplayed()
        await expect(byTestId('invoicing-box')).not.toBeExisting()

        await byTestId('settings-tab-invoicing').click()
        await expect(byTestId('settings-tab-invoicing')).toHaveElementClass('tab-active')
        await expect(byTestId('invoicing-box')).toBeDisplayed()
        await expect(byTestId('backup-box')).not.toBeExisting()

        await closeSettings()
        await openDialog('open-settings', 'settings-dialog')
        await expect(byTestId('invoicing-box')).toBeDisplayed()
    })

    it('switches the theme and remembers it', async () => {
        await expect($('html')).toHaveAttribute('data-theme', 'sunset')
        await openSettings('appearance')
        await expect(byTestId('theme-sunset')).toHaveElementClass('border-base-content')

        await byTestId('theme-nord').click()
        await expect($('html')).toHaveAttribute('data-theme', 'nord')
        await expect(byTestId('theme-nord')).toHaveElementClass('border-base-content')
        await closeSettings()

        await browser.refresh()
        await byTestId('nav-inbox').waitForDisplayed()
        await expect($('html')).toHaveAttribute('data-theme', 'nord')
    })

    it('expands one invoicing provider at a time', async () => {
        await openSettings('invoicing')
        await expect(byTestId('provider-mercury-body')).toBeDisplayed()
        await expect(byTestId('provider-mercury-body')).toHaveText(expect.stringContaining('enter 0.0.0.0/0'))
        await expect(byTestId('provider-xero-body')).not.toBeExisting()

        await byTestId('provider-xero-toggle').click()
        await expect(byTestId('provider-xero-body')).toHaveText("Sending invoices to Xero isn't available yet. It's planned for a future version.")
        await expect(byTestId('provider-mercury-body')).not.toBeExisting()

        await byTestId('provider-wave-toggle').click()
        await expect(byTestId('provider-wave-body')).toBeDisplayed()
        await expect(byTestId('provider-xero-body')).not.toBeExisting()

        await byTestId('provider-wave-toggle').click()
        await expect(byTestId('provider-wave-body')).not.toBeExisting()
        await expect(byTestId('provider-mercury-body')).not.toBeExisting()

        await byTestId('provider-mercury-toggle').click()
        await expect(byTestId('mercury-api-key')).toBeDisplayed()
    })

    it('expands Mercury each time Settings opens', async () => {
        await openSettings('invoicing')
        await byTestId('provider-mercury-toggle').click()
        await expect(byTestId('provider-mercury-body')).not.toBeExisting()
        await closeSettings()

        await openDialog('open-settings', 'settings-dialog')
        await expect(byTestId('provider-mercury-body')).toBeDisplayed()
    })
})
