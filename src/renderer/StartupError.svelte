<script lang="ts">
  import './assets/phosphor/regular/style.css'
  import './app.css'
  import type { StartupError } from '../shared/types'

  let error = $state<StartupError | null>(null)
  let copied = $state(false)

  void window.opentasklog.startupError('get').then((e) => (error = e))

  async function copy() {
    await window.opentasklog.startupError('copy')
    copied = true
    setTimeout(() => (copied = false), 2000)
  }
</script>

<svelte:head><title>OpenTasklog couldn't start</title></svelte:head>

<main class="flex flex-col gap-4 h-screen p-6 text-[13px]" data-testid="startup-error">
  <div class="flex items-start gap-3">
    <i class="ph ph-warning-circle text-3xl text-error"></i>
    <div class="flex flex-col gap-1">
      <h1 class="text-lg font-semibold">OpenTasklog couldn't start</h1>
      <p class="opacity-70">
        Something went wrong while opening the app. Please copy the error and report it so we can fix it.
      </p>
    </div>
  </div>

  {#if error}
    <p class="font-medium break-words select-text" data-testid="startup-error-message">{error.message}</p>
    <pre
      class="flex-1 min-h-0 overflow-auto p-3 rounded-box bg-base-200 text-xs font-mono whitespace-pre-wrap break-words select-text"
      data-testid="startup-error-details">{error.details}</pre>
  {/if}

  <div class="flex items-center gap-2">
    <button class="btn btn-sm btn-ghost" data-testid="startup-error-copy" onclick={copy}>
      <i class="ph {copied ? 'ph-check' : 'ph-copy'} text-base"></i>
      {copied ? 'Copied' : 'Copy error'}
    </button>
    <button class="btn btn-sm btn-ghost" data-testid="startup-error-report" onclick={() => window.opentasklog.startupError('report')}>
      <i class="ph ph-github-logo text-base"></i>
      Report the issue
    </button>
    <button class="btn btn-sm btn-ghost" data-testid="startup-error-data" onclick={() => window.opentasklog.startupError('open-data-folder')}>
      <i class="ph ph-folder-open text-base"></i>
      Show data folder
    </button>
    <span class="flex-1"></span>
    <button class="btn btn-sm" data-testid="startup-error-quit" onclick={() => window.opentasklog.startupError('quit')}>Quit</button>
  </div>
</main>
