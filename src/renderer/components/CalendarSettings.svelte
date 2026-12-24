<script lang="ts">
  import type { GoogleCalendarStatus } from '../../shared/types'
  import { api } from '../api'
  import { formatDay, formatTime } from '../format'
  import { app, errorMessage } from '../state.svelte'

  let status = $state<GoogleCalendarStatus | null>(null)
  let busy = $state<'connect' | 'sync' | null>(null)
  let error = $state<string | null>(null)
  let confirmingDisconnect = $state(false)

  void api.getGoogleCalendar().then((s) => (status = s))

  async function update(fn: () => Promise<GoogleCalendarStatus>, kind: 'connect' | 'sync' | null = null) {
    busy = kind
    error = null
    try {
      status = await fn()
    } catch (e) {
      error = errorMessage(e)
    } finally {
      busy = null
      await app.refresh()
    }
  }

  async function disconnect() {
    confirmingDisconnect = false
    await update(() => api.disconnectGoogleCalendar())
  }
</script>

<section class="flex flex-col gap-3" data-testid="calendar-box">
  <p class="text-xs opacity-60">
    Add meetings from Google Calendar. Their titles and times stay in sync with Google, from a week ago to 8 weeks ahead. You still
    choose the project, confirm whether each meeting happened, and invoice it here.
  </p>

  {#if status && !status.available}
    <p class="text-xs opacity-60" data-testid="google-unavailable">This build of OpenTasklog can't connect to Google Calendar.</p>
  {:else if status && !status.connected}
    <button type="button" class="btn btn-ghost btn-sm self-start" disabled={busy !== null} data-testid="google-connect" onclick={() => update(api.connectGoogleCalendar, 'connect')}>
      <i class="ph ph-google-logo text-base"></i>{busy === 'connect' ? 'Waiting for Google…' : 'Connect Google Calendar'}
    </button>
    {#if busy === 'connect'}
      <p class="text-xs opacity-60" data-testid="google-waiting">Finish signing in in your browser.</p>
    {/if}
  {:else if status}
    <div class="flex items-center gap-2 text-[13px]">
      <i class="ph ph-google-logo text-base opacity-70"></i>
      <span class="flex-1 truncate" data-testid="google-account">{status.account || 'Connected'}</span>
      {#if confirmingDisconnect}
        <span class="text-xs opacity-70">Disconnect?</span>
        <button type="button" class="btn btn-ghost btn-xs text-error" data-testid="google-disconnect-confirm" onclick={disconnect}>Disconnect</button>
        <button type="button" class="btn btn-ghost btn-xs" onclick={() => (confirmingDisconnect = false)}>Cancel</button>
      {:else}
        <button type="button" class="btn btn-ghost btn-xs text-error opacity-70" data-testid="google-disconnect" onclick={() => (confirmingDisconnect = true)}>
          <i class="ph ph-plugs text-sm"></i>Disconnect
        </button>
      {/if}
    </div>
    {#if confirmingDisconnect}
      <p class="text-xs opacity-60">Upcoming meetings from Google are removed. Past ones stay, with their time and invoices.</p>
    {/if}

    <div class="text-xs uppercase tracking-wide opacity-50 mt-1">Calendars</div>
    <div class="flex flex-col gap-1.5">
      {#each status.calendars as calendar (calendar.id)}
        <div class="flex items-center gap-2" data-testid="google-calendar" data-calendar={calendar.id}>
          <label class="flex items-center gap-2 text-[13px] flex-1 min-w-0 cursor-pointer">
            <input
              type="checkbox"
              class="checkbox checkbox-xs"
              checked={calendar.enabled}
              data-testid="google-calendar-enabled"
              onchange={(e) => update(() => api.setGoogleCalendarEnabled(calendar.id, e.currentTarget.checked))}
            />
            <span class="truncate" title={calendar.id}>{calendar.name}</span>
          </label>
          <select
            class="select select-sm text-[13px] w-40 shrink-0"
            value={calendar.projectId ?? ''}
            title="Project for new meetings from this calendar"
            data-testid="google-calendar-project"
            onchange={(e) => update(() => api.setGoogleCalendarProject(calendar.id, e.currentTarget.value || null))}
          >
            <option value="">No project</option>
            {#each app.projects as p (p.id)}
              <option value={p.id}>{p.name}</option>
            {/each}
          </select>
        </div>
      {/each}
    </div>
    <p class="text-xs opacity-60">The project is used for meetings added from now on. You can change it on each meeting.</p>

    <div class="flex items-center gap-2">
      <span class="text-xs opacity-70 flex-1" data-testid="google-last-synced">
        {status.lastSyncedAt ? `Synced ${formatDay(status.lastSyncedAt)} at ${formatTime(status.lastSyncedAt)}` : 'Not synced yet'}
      </span>
      <button type="button" class="btn btn-ghost btn-xs" disabled={busy !== null} data-testid="google-sync" onclick={() => update(api.syncGoogleCalendar, 'sync')}>
        <i class="ph ph-arrows-clockwise text-sm"></i>{busy === 'sync' ? 'Syncing…' : 'Sync now'}
      </button>
    </div>
  {/if}

  {#if error ?? status?.error}
    <div class="text-xs text-error flex items-start gap-1.5" data-testid="google-error">
      <i class="ph ph-warning-circle text-sm"></i>{error ?? status?.error}
    </div>
  {/if}
</section>
