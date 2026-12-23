<script lang="ts">
  import './assets/phosphor/regular/style.css'
  import './app.css'
  import type { MeetingAlert } from '../shared/types'
  import { api } from './api'
  import { formatTime } from './format'

  let alerts = $state<MeetingAlert[]>([])
  let now = $state(Date.now())

  document.documentElement.style.background = 'transparent'
  document.body.style.background = 'transparent'
  window.opentasklog.onMeetingAlerts((next) => (alerts = next))
  void api.getMeetingAlerts().then((next) => (alerts = next))

  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1000)
    return () => clearInterval(timer)
  })

  function countdown(startedAt: number): string {
    const ms = startedAt - now
    if (ms > 0) {
      const s = Math.ceil(ms / 1000)
      return `Starts in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
    }
    const minutes = Math.floor(-ms / 60000)
    return minutes < 1 ? 'Starting now' : `Started ${minutes} min ago`
  }

  const dismiss = () => void api.dismissMeetingAlerts()
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && dismiss()} />

<main class="fixed inset-0 flex items-center justify-center bg-base-300/95 select-none" data-testid="meeting-alert">
  <div class="flex flex-col items-center gap-8 max-w-2xl px-8 text-center">
    {#each alerts as alert (alert.entryId)}
      <div class="flex flex-col items-center gap-3" data-testid="meeting-alert-item">
        <div class="flex items-center gap-2 text-lg opacity-70 tabular-nums" data-testid="meeting-alert-countdown">
          <i class="ph ph-users"></i>
          {countdown(alert.startedAt)}
        </div>
        <h1 class="text-5xl font-semibold leading-tight break-words" data-testid="meeting-alert-title">{alert.title}</h1>
        <div class="flex items-center gap-3 text-lg opacity-70">
          <span class="tabular-nums" data-testid="meeting-alert-time">{formatTime(alert.startedAt)} – {formatTime(alert.endedAt)}</span>
          {#if alert.projectName}
            <span class="flex items-center gap-1.5" data-testid="meeting-alert-project">
              <span class="size-2.5 rounded-full" style="background: {alert.projectColor}"></span>
              {alert.projectName}
            </span>
          {/if}
        </div>
        <button class="btn btn-ghost" data-testid="meeting-alert-open" onclick={() => api.openMeetingFromAlert(alert.taskId)}>
          <i class="ph ph-arrow-square-out text-base"></i>
          Open in OpenTasklog
        </button>
      </div>
    {/each}
    <button class="btn btn-ghost btn-lg" data-testid="meeting-alert-dismiss" onclick={dismiss}>
      Dismiss
      <kbd class="kbd kbd-sm">Esc</kbd>
    </button>
  </div>
</main>
