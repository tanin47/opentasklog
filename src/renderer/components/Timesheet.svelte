<script lang="ts">
  import { app } from '../state.svelte'
  import { formatHours } from '../format'
  import { formatDateSpan } from '../../shared/format'

  const rows = $derived(
    app.tasks
      .map((task) => ({ task, ms: app.taskMs(task) }))
      .filter((r) => r.ms > 0)
      .sort(
        (a, b) =>
          Number(a.task.invoices.length > 0) - Number(b.task.invoices.length > 0) ||
          (b.task.dueDate ?? '').localeCompare(a.task.dueDate ?? '') ||
          b.ms - a.ms ||
          a.task.title.localeCompare(b.task.title),
      ),
  )
  const totalMs = $derived(rows.reduce((sum, r) => sum + r.ms, 0))
</script>

<div class="p-3 max-w-4xl">
  <div class="flex items-center gap-3">
    <h1 class="text-xl font-semibold" data-testid="view-title">Timesheet</h1>
    {#if rows.length}
      <span class="text-xs opacity-50 tabular-nums" data-testid="timesheet-total">{formatHours(totalMs)}</span>
    {/if}
  </div>

  {#if rows.length}
    <table class="table table-sm mt-4 table-fixed" data-testid="timesheet">
      <thead>
        <tr class="text-xs opacity-60">
          <th>Task</th>
          <th class="w-1/5">Project</th>
          <th class="w-48">Tracked</th>
          <th class="w-28">Invoice</th>
          <th class="w-28 text-right">Time spent</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as { task, ms } (task.id)}
          {@const project = app.project(task.projectId)}
          {@const running = app.running?.taskId === task.id}
          <tr class="hover:bg-base-200 text-[13px]" data-testid="timesheet-row" data-title={task.title}>
            <td>
              <button class="flex items-center gap-2 min-w-0 max-w-full text-left cursor-pointer" data-testid="timesheet-task" onclick={() => app.select(task)}>
                {#if task.kind === 'meeting'}<i class="ph ph-users text-base opacity-60 shrink-0"></i>{:else if task.doneAt}<i class="ph ph-check-circle text-base opacity-60 shrink-0"></i>{/if}
                <span class="truncate">{task.title}</span>
              </button>
            </td>
            <td>
              {#if project}
                <span class="flex items-center gap-2 min-w-0 opacity-70">
                  <span class="size-2.5 rounded-sm shrink-0" style:background={project.color}></span><span class="truncate">{project.name}</span>
                </span>
              {/if}
            </td>
            <td class="whitespace-nowrap tabular-nums opacity-70" data-testid="timesheet-dates">
              {#if task.trackedFrom !== null}{formatDateSpan(task.trackedFrom, running ? app.now : (task.trackedTo ?? task.trackedFrom))}{/if}
            </td>
            <td>
              {#if task.invoices.length}
                {@const [first, ...others] = task.invoices}
                <span class="flex items-center gap-1.5 min-w-0 whitespace-nowrap" title={others.length ? `Also on ${others.map((i) => i.number).join(', ')}` : undefined} data-testid="timesheet-invoice">
                  <button class="inline-flex items-center gap-1 min-w-0 opacity-70 hover:opacity-100 cursor-pointer" data-testid="timesheet-invoice-link" onclick={() => app.show({ kind: 'invoice', invoiceId: first.id })}>
                    <i class="ph ph-receipt text-base shrink-0"></i><span class="truncate">{first.number}</span>
                  </button>
                  {#if others.length}<span class="text-xs opacity-50 shrink-0" data-testid="timesheet-invoice-more">+{others.length}</span>{/if}
                </span>
              {/if}
            </td>
            <td class={['text-right tabular-nums whitespace-nowrap', running ? 'text-success' : 'opacity-70']} data-testid="timesheet-time">{formatHours(ms)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <div class="py-16 flex flex-col items-center gap-2 text-[13px] opacity-40" data-testid="no-timesheet">
      <i class="ph ph-clock text-4xl"></i>
      No time tracked yet
    </div>
  {/if}
</div>
