<script lang="ts">
  import type { DockTimerStatus } from '../../shared/types'
  import { api } from '../api'
  import { app, errorMessage } from '../state.svelte'
  import NotificationPermissionStatus from './NotificationPermissionStatus.svelte'

  const mac = window.opentasklog.platform === 'darwin'
  const alertOptions: { value: number | null; label: string }[] = [
    { value: null, label: "Don't alert" },
    { value: 0, label: 'When it starts' },
    { value: 1, label: '1 minute before' },
    { value: 2, label: '2 minutes before' },
    { value: 5, label: '5 minutes before' },
    { value: 10, label: '10 minutes before' },
  ]

  let status = $state<DockTimerStatus | null>(null)
  let alertMinutes = $state<number | null | undefined>(undefined)

  async function update(fn: () => Promise<DockTimerStatus>) {
    try {
      status = await fn()
    } catch (e) {
      app.error = errorMessage(e)
    }
  }

  const refresh = () => (mac ? update(() => api.getDockTimer()) : undefined)

  void refresh()
  void api.getMeetingAlertMinutes().then((minutes) => (alertMinutes = minutes))

  async function setAlertMinutes(value: string) {
    try {
      alertMinutes = await api.setMeetingAlertMinutes(value === '' ? null : Number(value))
    } catch (e) {
      app.error = errorMessage(e)
    }
  }

  async function openSettings() {
    try {
      await api.openNotificationSettings()
    } catch (e) {
      app.error = errorMessage(e)
    }
  }
</script>

<svelte:window onfocus={refresh} />

<section class="flex flex-col gap-3" data-testid="general-box">
  {#if alertMinutes !== undefined}
    <div class="flex items-start justify-between gap-3">
      <span class="flex flex-col gap-0.5">
        <span class="text-[13px]">Meeting alert</span>
        <span class="text-xs opacity-60">Cover the screen when a meeting is about to start, so you don't miss it.</span>
      </span>
      <select
        class="select select-sm w-44 shrink-0 text-[13px]"
        data-testid="meeting-alert-minutes"
        value={alertMinutes === null ? '' : String(alertMinutes)}
        onchange={(e) => setAlertMinutes(e.currentTarget.value)}
      >
        {#each alertOptions as option (option.label)}
          <option value={option.value === null ? '' : String(option.value)}>{option.label}</option>
        {/each}
      </select>
    </div>
  {/if}
  {#if status}
    <label class="flex items-start gap-3 cursor-pointer">
      <input
        type="checkbox"
        class="toggle toggle-sm mt-0.5"
        checked={status.enabled}
        data-testid="dock-timer-toggle"
        onchange={(e) => update(() => api.setDockTimer(e.currentTarget.checked))}
      />
      <span class="flex flex-col gap-0.5">
        <span class="text-[13px]">Show the timer on the Dock</span>
        <span class="text-xs opacity-60">Show the running time on the OpenTasklog icon in the Dock.</span>
      </span>
    </label>
    {#if status.enabled}
      <NotificationPermissionStatus
        permission={status.permission}
        onrequest={() => update(() => api.requestNotifications())}
        onopensettings={openSettings}
      />
    {/if}
  {/if}
</section>
