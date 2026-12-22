<script lang="ts">
  import { untrack } from 'svelte'
  import { app } from '../state.svelte'
  import { toDateInput } from '../format'

  let dialog: HTMLDialogElement
  let title = $state('')
  let projectId = $state('')
  let date = $state('')
  let start = $state('')
  let end = $state('')

  const pad = (n: number) => String(n).padStart(2, '0')
  const toTimeInput = (ms: number) => {
    const d = new Date(ms)
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  const at = (time: string) => (date && time ? new Date(`${date}T${time}`).getTime() : NaN)

  const startedAt = $derived(at(start))
  const endedAt = $derived(at(end))
  const problem = $derived.by(() => {
    if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) return 'Enter a date and time'
    if (endedAt <= startedAt) return 'End must be after start'
    return null
  })

  $effect(() => {
    const draft = app.meetingDialog
    if (!draft) return
    untrack(() => {
      title = ''
      projectId = app.view?.kind === 'project' ? app.view.projectId : ''
      date = toDateInput(draft.startedAt)
      start = toTimeInput(draft.startedAt)
      end = toTimeInput(draft.endedAt)
      dialog.showModal()
    })
  })

  async function save(e: SubmitEvent) {
    e.preventDefault()
    if (problem || !title.trim()) return
    await app.createMeeting({ title, projectId: projectId || null, startedAt, endedAt })
    if (!app.error) close()
  }

  function close() {
    app.meetingDialog = null
    dialog.close()
  }

  function onClose() {
    if (!dialog.open) app.meetingDialog = null
  }
</script>

<dialog class="modal" bind:this={dialog} onclose={onClose}>
  <form class="modal-box bg-base-200 max-w-sm flex flex-col gap-3" onsubmit={save} data-testid="meeting-dialog">
    <h3 class="font-semibold text-base">New meeting</h3>
    <label class="flex flex-col gap-1 text-xs opacity-80">
      Title
      <input class="input input-sm text-[13px] w-full" bind:value={title} data-testid="meeting-title" />
    </label>
    <label class="flex flex-col gap-1 text-xs opacity-80">
      Project
      <select class="select select-sm text-[13px] w-full" bind:value={projectId} data-testid="meeting-project">
        <option value="">No project</option>
        {#each app.projects as p (p.id)}
          <option value={p.id}>{p.name}</option>
        {/each}
      </select>
    </label>
    <label class="flex flex-col gap-1 text-xs opacity-80">
      Date
      <input type="date" class="input input-sm text-[13px] w-full" bind:value={date} data-testid="meeting-date" />
    </label>
    <div class="flex gap-2">
      <label class="flex flex-col gap-1 text-xs opacity-80 flex-1">
        Start
        <input type="time" class="input input-sm text-[13px] w-full" bind:value={start} data-testid="meeting-start" />
      </label>
      <label class="flex flex-col gap-1 text-xs opacity-80 flex-1">
        End
        <input type="time" class="input input-sm text-[13px] w-full" bind:value={end} data-testid="meeting-end" />
      </label>
    </div>
    {#if problem}<p class="text-[13px] text-error" data-testid="meeting-problem">{problem}</p>{/if}
    <div class="modal-action mt-2">
      <button type="button" class="btn btn-sm btn-ghost" onclick={close}>Cancel</button>
      <button type="submit" class="btn btn-sm btn-neutral" disabled={!!problem || !title.trim()} data-testid="meeting-save">Add meeting</button>
    </div>
  </form>
  <form method="dialog" class="modal-backdrop"><button>close</button></form>
</dialog>
