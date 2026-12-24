<script lang="ts">
  import type { Priority, Task } from '../../shared/types'
  import { app, meetingStatus } from '../state.svelte'
  import { formatDateRange, formatDueDate, formatTime, isOverdue } from '../format'

  let {
    task,
    showProject,
    onschedule,
    onmenu,
  }: { task: Task; showProject: boolean; onschedule: (anchor: HTMLElement) => void; onmenu: (x: number, y: number) => void } = $props()

  const running = $derived(app.running?.taskId === task.id)
  const selected = $derived(app.selectedTaskId === task.id)
  const project = $derived(app.project(task.projectId))
  const blockers = $derived(task.blockers.filter((b) => !b.doneAt))
  const dateText = $derived(
    task.dueDate ? (task.startDate ? formatDateRange(task.startDate, task.dueDate, app.now) : formatDueDate(task.dueDate, app.now)) : '',
  )
  const overdue = $derived(!!task.dueDate && !task.doneAt && task.kind === 'task' && isOverdue(task.dueDate, app.now))
  const status = $derived(meetingStatus(task, app.now))

  function schedule(e: MouseEvent & { currentTarget: HTMLElement }) {
    e.stopPropagation()
    onschedule(e.currentTarget)
  }
</script>

<div
  class={[
    'group min-w-80 flex items-start gap-2 px-2 py-0.5 rounded-md border cursor-pointer text-xs',
    running ? 'bg-success/10 border-success/30' : selected ? 'bg-base-200 border-base-content/10' : 'border-transparent hover:bg-base-200',
  ]}
  data-testid="task-row"
  data-task-title={task.title}
  data-running={running}
  onclick={() => app.select(task)}
  oncontextmenu={(e) => {
    e.preventDefault()
    onmenu(e.clientX, e.clientY)
  }}
>
  <div class="h-6 flex items-center shrink-0">
    {#if status}
      <i
        class={['ph ph-users text-base w-4 text-center', status === 'review' ? 'text-warning' : 'opacity-60']}
        title={{ upcoming: 'Upcoming meeting', review: 'Did this meeting happen?', happened: 'Meeting happened', canceled: 'Meeting canceled' }[status]}
        data-testid="task-meeting"
        data-status={status}
      ></i>
    {:else}
      <input
        type="checkbox"
        class="checkbox checkbox-xs"
        checked={!!task.doneAt}
        data-testid="task-done"
        onclick={(e) => e.stopPropagation()}
        onchange={(e) => app.updateTask(task.id, { done: e.currentTarget.checked })}
      />
    {/if}
  </div>
  <span class={['flex-1 min-w-24 truncate text-[13px] leading-6', task.doneAt && 'line-through opacity-50']} title={task.title} data-testid="task-title">{task.title}</span>
  <div class="h-6 flex items-center gap-2 shrink-0 whitespace-nowrap">
    {#if blockers.length && !task.doneAt}
      <i class="ph ph-prohibit text-sm shrink-0 text-warning" title={blockers.map((b) => b.text).join('\n')} data-testid="task-blocked"></i>
    {/if}
    {#if task.subtasks.length}
      <span class="flex items-center gap-1 tabular-nums opacity-60" title="Subtasks" data-testid="task-subtasks">
        <i class="ph ph-list-checks text-sm"></i>{task.subtasks.filter((s) => s.doneAt).length}/{task.subtasks.length}
      </span>
    {/if}
    {#if task.priority && !task.doneAt}
      <select
        class="rich-select shrink-0"
        value={String(task.priority)}
        title="{['', 'Low', 'Medium', 'High'][task.priority]} priority"
        data-testid="task-priority"
        data-priority={task.priority}
        onclick={(e) => e.stopPropagation()}
        onchange={(e) => app.updateTask(task.id, { priority: Number(e.currentTarget.value) as Priority })}
      >
        <button class="flex items-center rounded px-0.5 -mx-0.5 cursor-pointer hover:bg-base-content/10">
          <i class={['ph ph-flag text-sm', task.priority === 3 ? 'text-error' : task.priority === 2 ? 'text-info' : 'opacity-50']}></i>
        </button>
        <option value="0"><i class="ph ph-flag text-sm shrink-0 opacity-20"></i>None</option>
        <option value="1"><i class="ph ph-flag text-sm shrink-0 opacity-50"></i>Low</option>
        <option value="2"><i class="ph ph-flag text-sm shrink-0 text-info"></i>Medium</option>
        <option value="3"><i class="ph ph-flag text-sm shrink-0 text-error"></i>High</option>
      </select>
    {/if}
    {#if task.meeting}
      <span class="flex items-center gap-1 text-xs shrink-0 tabular-nums opacity-60" data-testid="task-date">
        <i class={['ph text-sm', task.repeat ? 'ph-arrows-clockwise' : 'ph-clock']} data-testid={task.repeat ? 'task-repeat' : undefined}></i>{task.dueDate ? formatDueDate(task.dueDate, app.now) : ''} {formatTime(task.meeting.startedAt)}
      </span>
    {:else if dateText}
      <button
        class={['flex items-center gap-1 text-xs shrink-0 tabular-nums rounded px-1 -mx-1 hover:bg-base-content/10', overdue ? 'text-error' : 'opacity-60 hover:opacity-100']}
        title="Change date"
        data-testid="task-date"
        data-overdue={overdue}
        onclick={schedule}
      >
        <i class={['ph text-sm', task.repeat ? 'ph-arrows-clockwise' : 'ph-calendar-blank']} data-testid={task.repeat ? 'task-repeat' : undefined}></i>{dateText}
      </button>
    {:else}
      <button class="btn btn-ghost btn-xs btn-square opacity-0 group-hover:opacity-60 hover:opacity-100" title="Set date" data-testid="task-set-date" onclick={schedule}>
        <i class="ph ph-calendar-blank text-sm"></i>
      </button>
    {/if}
    {#if task.invoices.length === 1}
      <button
        class="badge badge-sm badge-ghost gap-1 shrink-0 opacity-70 hover:opacity-100"
        title="Open invoice {task.invoices[0].number}"
        data-testid="task-invoice"
        onclick={(e) => {
          e.stopPropagation()
          app.show({ kind: 'invoice', invoiceId: task.invoices[0].id })
        }}
      >
        <i class="ph ph-receipt"></i>{task.invoices[0].number}
      </button>
    {:else if task.invoices.length > 1}
      <span
        class="badge badge-sm badge-ghost gap-1 shrink-0 opacity-70"
        title={task.invoices.map((i) => i.number).join(', ')}
        data-testid="task-invoice"
      >
        <i class="ph ph-receipt"></i>{task.invoices.length} invoices
      </span>
    {/if}
    {#if showProject}
      <select
        class="rich-select shrink-0"
        value={project?.id ?? ''}
        title={project?.name ?? 'No project'}
        data-testid="task-project"
        onclick={(e) => e.stopPropagation()}
        onchange={(e) => app.updateTask(task.id, { projectId: e.currentTarget.value || null })}
      >
        <button class="badge badge-sm badge-ghost gap-1.5 opacity-70 hover:opacity-100 cursor-pointer">
          {#if project}
            <span class="size-2 shrink-0 rounded-sm" style:background={project.color}></span><span class="max-w-[6ch] truncate">{project.name}</span>
          {:else}
            <span class="size-2 shrink-0 rounded-sm border border-base-content/30"></span><span class="max-w-[6ch] truncate">No project</span>
          {/if}
        </button>
        <option value=""><span class="size-2.5 shrink-0 rounded-sm border border-base-content/30"></span>No project</option>
        {#each app.projects as p (p.id)}
          <option value={p.id}><span class="size-2.5 shrink-0 rounded-sm" style:background={p.color}></span>{p.name}</option>
        {/each}
      </select>
    {/if}
    {#if status}
      <span class="w-6 shrink-0"></span>
    {:else if running}
      <button class="btn btn-ghost btn-xs btn-square text-error" title="Stop timer" data-testid="task-stop" onclick={(e) => { e.stopPropagation(); app.stopTimer() }}>
        <i class="ph ph-stop text-base"></i>
      </button>
    {:else}
      <button class="btn btn-ghost btn-xs btn-square opacity-60 group-hover:opacity-100" title="Start timer" data-testid="task-start" onclick={(e) => { e.stopPropagation(); if (app.selectedTaskId) app.select(task); app.startTimer(task.id) }}>
        <i class="ph ph-play text-base"></i>
      </button>
    {/if}
  </div>
</div>
