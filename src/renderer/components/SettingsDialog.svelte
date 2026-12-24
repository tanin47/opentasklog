<script lang="ts">
  import { untrack } from 'svelte'
  import type { BackupFile, BackupStatus } from '../../shared/types'
  import { api } from '../api'
  import { formatDay, formatTime } from '../format'
  import { COMING_SOON_PROVIDERS } from '../providers'
  import { app, errorMessage } from '../state.svelte'
  import { applyTheme, loadTheme, THEMES, type Theme } from '../theme'
  import GeneralSettings from './GeneralSettings.svelte'
  import CalendarSettings from './CalendarSettings.svelte'

  const tabs = [
    { id: 'general', name: 'General', icon: 'ph-gear-six' },
    { id: 'backup', name: 'Backup', icon: 'ph-cloud-arrow-up' },
    { id: 'calendar', name: 'Calendar', icon: 'ph-calendar-blank' },
    { id: 'invoicing', name: 'Invoicing', icon: 'ph-receipt' },
    { id: 'appearance', name: 'Appearance', icon: 'ph-palette' },
  ] as const

  let dialog: HTMLDialogElement
  let apiKey = $state('')
  let sandbox = $state(false)
  let confirmingRemove = $state(false)
  let testing = $state(false)
  let testResult = $state<{ ok: boolean; message: string } | null>(null)
  let backup = $state<BackupStatus | null>(null)
  let backupBusy = $state(false)
  let backupError = $state<string | null>(null)
  let restoring = $state<BackupFile | null>(null)
  let exported = $state<string | null>(null)
  let expanded = $state<string | null>('mercury')
  let theme = $state<Theme>(loadTheme())

  function chooseTheme(next: Theme) {
    theme = next
    applyTheme(next)
  }

  const mercury = $derived(app.integrations?.mercury)

  $effect(() => {
    if (!app.settingsOpen) return
    untrack(() => {
      apiKey = ''
      sandbox = mercury?.sandbox ?? false
      confirmingRemove = false
      testResult = null
      backupError = null
      restoring = null
      exported = null
      expanded = 'mercury'
      void api.getBackupStatus().then((status) => (backup = status))
      dialog.showModal()
    })
  })

  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  async function saveMercury() {
    const key = apiKey.trim()
    await app.saveMercurySettings({ sandbox, ...(key && { apiKey: key }) })
    if (key && apiKey.trim() === key) apiKey = ''
  }

  async function testKey() {
    testing = true
    testResult = null
    try {
      const accounts = await api.testMercurySettings({ sandbox, ...(apiKey.trim() && { apiKey }) })
      testResult = {
        ok: true,
        message:
          accounts.length === 0
            ? 'The key works, but there are no checking or savings accounts to get paid into.'
            : `The key works. Found ${accounts.length} ${accounts.length === 1 ? 'account' : 'accounts'} to get paid into.`,
      }
    } catch (e) {
      testResult = { ok: false, message: errorMessage(e) }
    } finally {
      testing = false
    }
  }

  async function removeKey() {
    await app.saveMercurySettings({ apiKey: '', sandbox: false })
    apiKey = ''
    sandbox = false
    confirmingRemove = false
  }

  async function updateBackup(fn: () => Promise<BackupStatus | null>) {
    backupBusy = true
    backupError = null
    try {
      backup = (await fn()) ?? backup
    } catch (e) {
      backupError = errorMessage(e)
      backup = await api.getBackupStatus()
    } finally {
      backupBusy = false
    }
  }

  async function exportData() {
    backupBusy = true
    backupError = null
    exported = null
    try {
      exported = await api.exportData()
    } catch (e) {
      backupError = errorMessage(e)
    } finally {
      backupBusy = false
    }
  }

  async function chooseRestore() {
    backupError = null
    exported = null
    try {
      restoring = await api.chooseBackupFile()
    } catch (e) {
      backupError = errorMessage(e)
    }
  }

  async function restore() {
    backupBusy = true
    try {
      await api.restoreBackup()
      location.reload()
    } catch (e) {
      backupError = errorMessage(e)
      restoring = null
      backupBusy = false
    }
  }

  function toggle(provider: string) {
    expanded = expanded === provider ? null : provider
  }

  const showFolderLabel =
    window.opentasklog.platform === 'darwin' ? 'Show in Finder' : window.opentasklog.platform === 'win32' ? 'Show in File Explorer' : 'Open folder'

  async function showFolder() {
    backupError = null
    try {
      await api.showBackupFolder()
    } catch (e) {
      backupError = errorMessage(e)
    }
  }

  const describeBackup = (ms: number) => `${formatDay(ms)} at ${formatTime(ms)}`

  function close() {
    app.settingsOpen = false
    dialog.close()
  }

  function onClose() {
    if (!dialog.open) app.settingsOpen = false
  }
</script>

<dialog class="modal" bind:this={dialog} onclose={onClose}>
  <form class="modal-box bg-base-200 max-w-xl flex flex-col gap-4" onsubmit={submit} data-testid="settings-dialog">
    <div class="flex items-center justify-between">
      <h3 class="font-semibold text-base">Settings</h3>
      <button type="button" class="btn btn-ghost btn-sm btn-square -mr-2" title="Close" data-testid="settings-close" onclick={close}>
        <i class="ph ph-x text-base"></i>
      </button>
    </div>

    <div class="tabs tabs-border -mt-2 -ml-3">
      {#each tabs as tab (tab.id)}
        <button
          type="button"
          class={['tab gap-2', app.settingsTab === tab.id && 'tab-active']}
          data-testid={`settings-tab-${tab.id}`}
          onclick={() => (app.settingsTab = tab.id)}
        >
          <i class="ph {tab.icon} text-base opacity-70"></i>{tab.name}
        </button>
      {/each}
    </div>

    {#if app.settingsTab === 'general'}
      {#if app.settingsOpen}
        <GeneralSettings />
      {/if}

    {:else if app.settingsTab === 'calendar'}
      {#if app.settingsOpen}
        <CalendarSettings />
      {/if}

    {:else if app.settingsTab === 'backup'}
      <section class="flex flex-col gap-2" data-testid="backup-box">
        <p class="text-xs opacity-60">
          Choose a folder that Google Drive, Dropbox, OneDrive, iCloud Drive or another service syncs, so your backups are stored in the
          cloud too. OpenTasklog saves a copy of your data there every 30 minutes while you make changes, and when you quit. It keeps
          the latest 100 copies and deletes older ones.
        </p>
        <p class="text-xs opacity-60">
          Backups and exports are JSON files. An export is a single file with all your data, including attachments, that you can
          import on another computer or read with other tools.
        </p>
        {#if backup?.folder}
          <label class="flex flex-col gap-1 text-xs opacity-80">
            Backup folder
            <textarea
              readonly
              class="textarea textarea-sm w-full min-h-0 resize-none field-sizing-content font-mono break-all"
              value={backup.folder}
              data-testid="backup-folder"
            ></textarea>
          </label>
          <div class="flex items-center gap-2">
            <button type="button" class="btn btn-ghost btn-xs" disabled={backupBusy} data-testid="backup-show" onclick={showFolder}>
              <i class="ph ph-folder-open text-sm"></i>{showFolderLabel}
            </button>
            <button type="button" class="btn btn-ghost btn-xs" disabled={backupBusy} data-testid="backup-choose" onclick={() => updateBackup(api.chooseBackupFolder)}>
              <i class="ph ph-folder-simple-dashed text-sm"></i>Change
            </button>
            <button type="button" class="btn btn-ghost btn-xs text-error ml-auto" disabled={backupBusy} data-testid="backup-off" onclick={() => updateBackup(api.turnOffBackups)}>
              <i class="ph ph-power text-sm"></i>Turn off
            </button>
          </div>
          <div class="text-xs opacity-70" data-testid="backup-last">
            {backup.lastBackupAt ? `Last backup ${describeBackup(backup.lastBackupAt)}` : 'No backups yet'} · {backup.count === 1 ? '1 copy' : `${backup.count} copies`}
          </div>
        {/if}
        {#if backupError ?? backup?.error}
          <div class="text-xs text-error flex items-start gap-1.5" data-testid="backup-error">
            <i class="ph ph-warning-circle text-sm"></i>{backupError ?? backup?.error}
          </div>
        {/if}
        {#if exported}
          <div class="text-xs opacity-70 break-all" data-testid="export-done">Exported to {exported}</div>
        {/if}
        {#if restoring}
          <div class="flex flex-col gap-2 rounded-box bg-base-300 p-3 text-xs" data-testid="backup-restore-confirm">
            <span>
              Replace all your data with the data from {describeBackup(restoring.createdAt)}? A copy of your current data is saved first.
            </span>
            <span class="opacity-60 truncate" title={restoring.name}>{restoring.name}</span>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn btn-ghost btn-xs" disabled={backupBusy} onclick={() => (restoring = null)}>Cancel</button>
              <button type="button" class="btn btn-neutral btn-xs" disabled={backupBusy} data-testid="backup-restore-confirm-button" onclick={restore}>
                Import
              </button>
            </div>
          </div>
        {:else}
          <div class="flex items-center gap-2">
            {#if backup?.folder}
              <button type="button" class="btn btn-ghost btn-xs" disabled={backupBusy} data-testid="backup-now" onclick={() => updateBackup(api.backUpNow)}>
                <i class="ph ph-floppy-disk text-sm"></i>Back up now
              </button>
            {:else}
              <button type="button" class="btn btn-ghost btn-xs" disabled={backupBusy} data-testid="backup-choose" onclick={() => updateBackup(api.chooseBackupFolder)}>
                <i class="ph ph-folder-open text-sm"></i>Choose folder…
              </button>
            {/if}
            <button type="button" class="btn btn-ghost btn-xs" disabled={backupBusy} data-testid="backup-restore" onclick={chooseRestore}>
              <i class="ph ph-download-simple text-sm"></i>Import…
            </button>
            <button type="button" class="btn btn-ghost btn-xs" disabled={backupBusy} data-testid="export-data" onclick={exportData}>
              <i class="ph ph-export text-sm"></i>Export…
            </button>
          </div>
        {/if}
      </section>

    {:else if app.settingsTab === 'appearance'}
      <section class="flex flex-col gap-2" data-testid="appearance-box">
        <span class="text-xs opacity-80">Theme</span>
        <div class="grid grid-cols-3 gap-2 max-h-80 overflow-y-auto">
          {#each THEMES as name (name)}
            <button
              type="button"
              data-theme={name}
              class={['rounded-box bg-base-100 text-base-content border-2 px-2 py-1.5 flex items-center gap-2 text-left text-xs', theme === name ? 'border-base-content' : 'border-transparent']}
              data-testid={`theme-${name}`}
              onclick={() => chooseTheme(name)}
            >
              <span class="flex-1 truncate">{name}</span>
              <span class="flex gap-0.5">
                <span class="w-1.5 h-3 rounded-sm bg-primary"></span>
                <span class="w-1.5 h-3 rounded-sm bg-secondary"></span>
                <span class="w-1.5 h-3 rounded-sm bg-accent"></span>
                <span class="w-1.5 h-3 rounded-sm bg-neutral"></span>
              </span>
            </button>
          {/each}
        </div>
      </section>

    {:else}
      <section class="rounded-box border border-base-content/10 flex flex-col overflow-hidden" data-testid="invoicing-box">
        <div data-testid="provider-mercury">
          <button
            type="button"
            class="w-full flex items-center gap-2 px-4 py-2.5 text-left hover:bg-base-300/60"
            data-testid="provider-mercury-toggle"
            onclick={() => toggle('mercury')}
          >
            <i class="ph ph-bank text-base opacity-70"></i>
            <span class="font-medium flex-1">Mercury</span>
            {#if mercury?.configured}
              <span class="badge badge-sm badge-ghost" data-testid="mercury-connected">Key ending in {mercury.keyHint}</span>
            {:else}
              <span class="text-xs opacity-50">Not set up</span>
            {/if}
            <i class={['ph ph-caret-down text-sm opacity-60 transition-transform', expanded === 'mercury' && 'rotate-180']}></i>
          </button>
          {#if expanded === 'mercury'}
            <div class="px-4 pb-4 flex flex-col gap-2" data-testid="provider-mercury-body">
            <p class="text-xs opacity-60">
              Send invoices to Mercury with an API token. Create a read-write token in Mercury under Settings → API Tokens. When Mercury
              asks which IP addresses can use the token, enter <code class="font-mono">0.0.0.0/0</code>, so the token keeps working when
              your computer's IP address changes, for example on another Wi-Fi network.
            </p>
            <label class="flex flex-col gap-1 text-xs opacity-80">
              API key
              <input
                type="password"
                class="input input-sm w-full"
                bind:value={apiKey}
                oninput={() => (testResult = null)}
                onchange={saveMercury}
                placeholder={mercury?.configured ? 'Enter a new key to replace the saved one' : 'secret-token:mercury_production_…'}
                autocomplete="off"
                data-testid="mercury-api-key"
              />
            </label>
            <div class="flex items-center gap-2">
              <label class="flex items-center gap-2 text-xs opacity-80">
                <input type="checkbox" class="checkbox checkbox-xs" bind:checked={sandbox} onchange={() => ((testResult = null), saveMercury())} data-testid="mercury-sandbox" />
                Sandbox key
              </label>
              <button
                type="button"
                class="btn btn-ghost btn-xs ml-auto"
                disabled={testing || (!apiKey.trim() && !mercury?.configured)}
                data-testid="mercury-test"
                onclick={testKey}
              >
                <i class="ph ph-plugs-connected text-sm"></i>{testing ? 'Testing…' : 'Test key'}
              </button>
            </div>
            {#if testResult}
              <div class={['text-xs flex items-start gap-1.5', testResult.ok ? 'text-success' : 'text-error']} data-testid="mercury-test-result">
                <i class={['ph text-sm', testResult.ok ? 'ph-check-circle' : 'ph-warning-circle']}></i>{testResult.message}
              </div>
            {/if}
            {#if mercury?.configured}
              <div class="flex items-center gap-2">
                {#if confirmingRemove}
                  <span class="text-xs opacity-70">Remove the saved key?</span>
                  <button type="button" class="btn btn-ghost btn-xs text-error" data-testid="mercury-remove-confirm" onclick={removeKey}>Remove</button>
                  <button type="button" class="btn btn-ghost btn-xs" onclick={() => (confirmingRemove = false)}>Cancel</button>
                {:else}
                  <button type="button" class="btn btn-ghost btn-xs text-error opacity-70" data-testid="mercury-remove" onclick={() => (confirmingRemove = true)}>
                    <i class="ph ph-trash text-sm"></i>Remove key
                  </button>
                {/if}
              </div>
            {/if}
            </div>
          {/if}
        </div>

        {#each COMING_SOON_PROVIDERS as provider (provider.id)}
          <div class="border-t border-base-content/10" data-testid={`provider-${provider.id}`}>
            <button
              type="button"
              class="w-full flex items-center gap-2 px-4 py-2.5 text-left hover:bg-base-300/60"
              data-testid={`provider-${provider.id}-toggle`}
              onclick={() => toggle(provider.id)}
            >
              <i class="ph ph-receipt text-base opacity-40"></i>
              <span class="font-medium flex-1 opacity-60">{provider.name}</span>
              <span class="text-xs opacity-50">Coming soon</span>
              <i class={['ph ph-caret-down text-sm opacity-60 transition-transform', expanded === provider.id && 'rotate-180']}></i>
            </button>
            {#if expanded === provider.id}
              <p class="px-4 pb-4 text-xs opacity-60" data-testid={`provider-${provider.id}-body`}>
                Sending invoices to {provider.name} isn't available yet. It's planned for a future version.
              </p>
            {/if}
          </div>
        {/each}
      </section>
    {/if}

  </form>
  <form method="dialog" class="modal-backdrop"><button>close</button></form>
</dialog>
