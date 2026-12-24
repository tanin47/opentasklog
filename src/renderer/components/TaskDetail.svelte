<script lang="ts">
  import { untrack } from 'svelte'
  import type { Priority, Task, TimeEntry } from '../../shared/types'
  import { api } from '../api'
  import { app, meetingStatus } from '../state.svelte'
  import { formatClock, formatDay, formatTime, toDateInput } from '../format'
  import EntryRow from './EntryRow.svelte'
  import EntryForm from './EntryForm.svelte'
  import TaskSchedule from './TaskSchedule.svelte'
  import MeetingRepeat from './MeetingRepeat.svelte'
  import TaskAttachments from './TaskAttachments.svelte'
  import TaskChecklist from './TaskChecklist.svelte'
  import WindowControls from './WindowControls.svelte'

  let { task, width }: { task: Task; width: number } = $props()

  const mac = window.opentasklog.platform === 'darwin'

  let title = $state(untrack(() => task.title))
  let notes = $state(untrack(() => task.notes))
  let entries = $state<TimeEntry[]>([])
  let adding = $state(false)
  let confirmingDelete = $state(false)
  let dragDepth = $state(0)
  let editingTime = $state(false)

  const running = $derived(app.running?.taskId === task.id)
  const project = $derived(app.project(task.projectId))
  const status = $derived(meetingStatus(task, app.now))
  const meeting = $derived(task.meeting)
  const statusLabel = { upcoming: 'Upcoming meeting', review: 'Did this happen?', happened: 'Meeting happened', canceled: 'Meeting canceled' }

  const wholeMinute = (ms: number) => Math.floor(ms / 60000) * 60000

  $effect(() => {
    void app.version
    const id = task.id
    api.listEntries(id).then((list) => {
      if (id === task.id) entries = list
    })
  })

  function saveTitle() {
    title = title.replace(/\s*\n\s*/g, ' ')
    if (title.trim() && title !== task.title) app.updateTask(task.id, { title })
    else title = task.title
  }

  function saveNotes() {
    if (notes !== task.notes) app.updateTask(task.id, { notes })
  }

  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')

  function ondragenter(e: DragEvent) {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepth++
  }

  function ondragover(e: DragEvent) {
    if (!hasFiles(e)) return
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'copy'
  }

  function ondrop(e: DragEvent) {
    dragDepth = 0
    const files = [...(e.dataTransfer?.files ?? [])]
    if (!files.length) return
    e.preventDefault()
    void app.attachFiles(task.id, files)
  }

  function onpaste(e: ClipboardEvent) {
    const files = [...(e.clipboardData?.files ?? [])]
    if (!files.length) return
    e.preventDefault()
    void app.attachFiles(task.id, files)
  }

  async function saveTime(startedAt: number, endedAt: number | null) {
    if (!meeting) return
    await app.updateEntry(meeting.entryId, startedAt, endedAt)
    if (!app.error) editingTime = false
  }

  async function add(startedAt: number, endedAt: number | null) {
    await app.addEntry(task.id, startedAt, endedAt!)
    if (!app.error) adding = false
  }
</script>

<aside
  style:width="{width}px"
  class={['shrink-0 border-l border-base-content/10 bg-base-200 flex flex-col', dragDepth > 0 && 'outline-2 outline-dashed -outline-offset-4 outline-base-content/30']}
  data-testid="task-detail"
  {ondragenter}
  {ondragover}
  ondragleave={() => (dragDepth = Math.max(0, dragDepth - 1))}
  {ondrop}
>
  <header class={['h-9 shrink-0 flex items-center gap-2 pl-4 bg-base-300 border-b border-base-content/10 text-xs', mac && 'pr-1']} style="-webkit-app-region: drag">
    {#if status}
      <span class="flex items-center gap-2 min-w-0 opacity-60" data-testid="detail-status">
        <i class="ph ph-users text-sm shrink-0"></i><span class="truncate">{statusLabel[status]}</span>
      </span>
    {:else}
      <label class="flex items-center gap-2 min-w-0 opacity-60 cursor-pointer" style="-webkit-app-region: no-drag" data-testid="detail-status">
        <input
          type="checkbox"
          class="checkbox checkbox-xs shrink-0"
          checked={!!task.doneAt}
          data-testid="detail-done"
          onchange={(e) => app.updateTask(task.id, { done: e.currentTarget.checked })}
        />
        <span class="truncate">{task.doneAt ? 'Completed' : 'Open task'}</span>
      </label>
    {/if}
    <button class="btn btn-ghost btn-xs btn-square ml-auto opacity-60 hover:opacity-100" title="Close" data-testid="detail-close" style="-webkit-app-region: no-drag" onclick={() => app.select(null)}>
      <i class="ph ph-x text-base"></i>
    </button>
    {#if !mac}<WindowControls />{/if}
  </header>

  <div class="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3" data-testid="detail-body">

    <textarea
      class="bg-transparent text-base font-semibold outline-none border-b border-transparent focus:border-base-content/20 pb-1 shrink-0 resize-none overflow-hidden [field-sizing:content] break-words"
      rows="1"
      bind:value={title}
      readonly={!!task.source}
      title={task.source ? 'The title comes from Google Calendar' : undefined}
      data-testid="detail-title"
      onblur={saveTitle}
      onkeydown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        e.currentTarget.blur()
      }}
    ></textarea>

    <label class="flex items-center gap-2 text-[13px] opacity-80 whitespace-nowrap">
      <i class="ph ph-folder text-base"></i>Project
      <div class="select select-sm text-[13px] ml-auto min-w-0 flex-1 max-w-48">
        {#if project}<span class="size-2.5 shrink-0 rounded-sm" style:background={project.color} data-testid="detail-project-color"></span>{/if}
        <select
          class="rich-select ms-0 ps-0"
          value={task.projectId ?? ''}
          data-testid="detail-project"
          onchange={(e) => app.updateTask(task.id, { projectId: e.currentTarget.value || null })}
        >
          <option value=""><span class="size-2.5 shrink-0 rounded-sm border border-base-content/30"></span>No project</option>
          {#each app.projects as p (p.id)}
            <option value={p.id}><span class="size-2.5 shrink-0 rounded-sm" style:background={p.color}></span>{p.name}</option>
          {/each}
        </select>
      </div>
    </label>

    <label class="flex items-center gap-2 text-[13px] opacity-80 whitespace-nowrap">
      <i class="ph ph-flag text-base"></i>Priority
      <div class="select select-sm text-[13px] ml-auto min-w-0 flex-1 max-w-48">
        {#if task.priority}
          <i
            class={['ph ph-flag text-sm shrink-0', task.priority === 3 ? 'text-error' : task.priority === 2 ? 'text-info' : 'opacity-50']}
            data-testid="detail-priority-icon"
            data-priority={task.priority}
          ></i>
        {/if}
        <select
          class="rich-select ms-0 ps-0"
          value={String(task.priority)}
          data-testid="detail-priority"
          onchange={(e) => app.updateTask(task.id, { priority: Number(e.currentTarget.value) as Priority })}
        >
          <option value="0"><i class="ph ph-flag text-sm shrink-0 opacity-20"></i>None</option>
          <option value="1"><i class="ph ph-flag text-sm shrink-0 opacity-50"></i>Low</option>
          <option value="2"><i class="ph ph-flag text-sm shrink-0 text-info"></i>Medium</option>
          <option value="3"><i class="ph ph-flag text-sm shrink-0 text-error"></i>High</option>
        </select>
      </div>
    </label>

    <div class="flex items-start gap-2 text-[13px] opacity-80 whitespace-nowrap">
      <span class="flex items-center gap-2 h-6"><i class="ph ph-receipt text-base"></i>{task.invoices.length > 1 ? 'Invoices' : 'Invoice'}</span>
      <div class="ml-auto flex flex-wrap justify-end gap-0.5">
        {#each task.invoices as invoice (invoice.id)}
          <button class="btn btn-ghost btn-xs" data-testid="detail-invoice" onclick={() => app.show({ kind: 'invoice', invoiceId: invoice.id })}>
            {invoice.number}<i class="ph ph-arrow-square-out text-sm"></i>
          </button>
        {:else}
          <span class="opacity-50 pr-2 leading-6" data-testid="detail-invoice-none">Not invoiced</span>
        {/each}
      </div>
    </div>

    {#if status && meeting}
      <div class="flex flex-col gap-1">
        <div class="flex items-center gap-2 text-[13px] opacity-80 whitespace-nowrap">
          <i class="ph ph-calendar-blank text-base"></i>When
          {#if task.source}
            <span class={['ml-auto tabular-nums', status === 'canceled' && 'line-through']} data-testid="detail-meeting-time">
              {formatDay(meeting.startedAt, app.now)}, {formatTime(meeting.startedAt)} – {formatTime(meeting.endedAt)}
            </span>
          {:else if !editingTime}
            <button
              class={['ml-auto flex items-center gap-1 rounded px-1 -mx-1 tabular-nums hover:bg-base-content/10 cursor-pointer', status === 'canceled' && 'line-through']}
              title="Change time"
              data-testid="detail-meeting-time"
              onclick={() => (editingTime = true)}
            >
              {formatDay(meeting.startedAt, app.now)}, {formatTime(meeting.startedAt)} – {formatTime(meeting.endedAt)}
            </button>
          {/if}
        </div>
        {#if editingTime}
          <EntryForm startedAt={meeting.startedAt} endedAt={meeting.endedAt} onsave={saveTime} oncancel={() => (editingTime = false)} />
        {/if}
      </div>

      {#if task.source}
        <div class="flex items-center gap-2 text-[13px] opacity-80 whitespace-nowrap" data-testid="detail-source">
          <i class="ph ph-google-logo text-base"></i>Google Calendar
          {#if task.externalUrl}
            <a class="ml-auto inline-flex items-center gap-1 text-xs opacity-70 hover:opacity-100" href={task.externalUrl} target="_blank" data-testid="detail-source-link">
              Open<i class="ph ph-arrow-square-out text-sm"></i>
            </a>
          {/if}
        </div>
      {:else}
        <MeetingRepeat
          repeat={task.repeat}
          until={task.repeatUntil}
          min={toDateInput(meeting.startedAt)}
          prefix="detail"
          onchange={(repeat, until) => app.repeatMeeting(task.id, repeat, until)}
        />
        {#if task.repeat}
          <p class="text-xs opacity-50 -mt-1" data-testid="detail-repeat-hint">Changes to the repeat, title and project apply to this and later meetings.</p>
        {/if}
      {/if}

      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 border border-base-content/10 rounded-lg px-3 py-2 text-[13px]" data-testid="detail-meeting">
        {#if status === 'review'}
          <button class="btn btn-ghost btn-xs" data-testid="meeting-happened" onclick={() => app.updateTask(task.id, { done: true })}>
            <i class="ph ph-check text-base"></i>Happened
          </button>
          <button class="btn btn-ghost btn-xs" data-testid="meeting-cancel" onclick={() => app.updateTask(task.id, { canceled: true })}>
            <i class="ph ph-x text-base"></i>Didn't happen
          </button>
        {:else if status === 'upcoming'}
          <span class="opacity-60 flex-1 min-w-40">Its time counts once you confirm it happened.</span>
          <button class="btn btn-ghost btn-xs ml-auto" data-testid="meeting-cancel" onclick={() => app.updateTask(task.id, { canceled: true })}>Cancel meeting</button>
        {:else}
          <div class="mr-auto">
            <div class="opacity-60">{status === 'happened' ? 'Billable' : 'Canceled, not billable'}</div>
            <div class="text-xl font-semibold tabular-nums" data-testid="detail-total">{formatClock(app.taskMs(task))}</div>
          </div>
          <button
            class="btn btn-ghost btn-xs"
            data-testid="meeting-undo"
            onclick={() => app.updateTask(task.id, status === 'happened' ? { done: false } : { canceled: false })}
          >
            <i class="ph ph-arrow-counter-clockwise text-base"></i>Undo
          </button>
        {/if}
      </div>
    {:else}
      <TaskSchedule {task} prefix="detail" />
    {/if}

    {#key task.id}
      <TaskChecklist taskId={task.id} kind="blocker" items={task.blockers} />
      <TaskChecklist taskId={task.id} kind="subtask" items={task.subtasks} />
    {/key}

    <textarea
      class="textarea textarea-sm text-[13px] w-full min-h-20 shrink-0 resize-y"
      placeholder="Notes"
      bind:value={notes}
      data-testid="detail-notes"
      onblur={saveNotes}
      {onpaste}
    ></textarea>

    <TaskAttachments taskId={task.id} />

    {#if !status}
      <div class="flex items-center gap-3 border border-base-content/10 rounded-lg px-3 py-2">
        <div>
          <div class="text-[13px] opacity-60">Total tracked</div>
          <div class={['text-xl font-semibold tabular-nums', running && 'text-success']} data-testid="detail-total">{formatClock(app.taskMs(task))}</div>
        </div>
        {#if running}
          <button class="btn btn-sm ml-auto text-error" data-testid="detail-stop" onclick={() => app.stopTimer()}>
            <i class="ph ph-stop text-base"></i>Stop
          </button>
        {:else}
          <button class="btn btn-sm ml-auto" data-testid="detail-start" onclick={() => app.startTimer(task.id)}>
            <i class="ph ph-play text-base"></i>Start
          </button>
        {/if}
      </div>

      <div>
        <div class="text-xs uppercase tracking-wide opacity-50 mb-1">Time entries</div>
        <div class="flex flex-col" data-testid="entries">
          {#each entries as entry (entry.id)}
            <EntryRow {entry} />
          {:else}
            {#if !adding}<p class="text-[13px] opacity-40 py-2">No time tracked yet</p>{/if}
          {/each}
        </div>
        {#if adding}
          <EntryForm startedAt={wholeMinute(Date.now()) - 3600000} endedAt={wholeMinute(Date.now())} onsave={add} oncancel={() => (adding = false)} />
        {:else}
          <button class="inline-flex items-center gap-1 self-start text-xs opacity-70 hover:opacity-100 cursor-pointer mt-1" data-testid="add-entry" onclick={() => (adding = true)}>
            <i class="ph ph-plus text-base"></i>Add time manually
          </button>
        {/if}
      </div>
    {/if}

    <div class="mt-auto pt-4 flex items-center gap-2">
      {#if confirmingDelete}
        <span class="text-[13px] opacity-70">{status ? 'Delete this meeting?' : 'Delete this task and its time?'}</span>
        <button class="btn btn-ghost btn-xs text-error ml-auto" data-testid="task-delete-confirm" onclick={() => app.deleteTask(task.id)}>
          {task.kind === 'meeting' && task.repeat ? 'This one' : 'Delete'}
        </button>
        {#if task.kind === 'meeting' && task.repeat}
          <button class="btn btn-ghost btn-xs text-error" data-testid="task-delete-following" onclick={() => app.deleteTask(task.id, true)}>This and later</button>
        {/if}
        <button class="btn btn-ghost btn-xs" onclick={() => (confirmingDelete = false)}>Cancel</button>
      {:else}
        <button class="btn btn-ghost btn-xs text-error opacity-70" data-testid="task-delete" onclick={() => (confirmingDelete = true)}>
          <i class="ph ph-trash text-base"></i>{status ? 'Delete meeting' : 'Delete task'}
        </button>
      {/if}
    </div>
  </div>
</aside>
