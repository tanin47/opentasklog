<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity'
  import type { Task } from '../../shared/types'
  import { app } from '../state.svelte'
  import { formatQuantity } from '../format'

  let { invoiceId, onclose }: { invoiceId: string; onclose: () => void } = $props()

  let dialog: HTMLDialogElement
  let projectFilter = $state('all')
  const selected = new SvelteSet<string>()

  const available = $derived(app.tasks.filter((t) => t.doneAt && t.trackedMs > 0 && !t.invoices.some((i) => i.id === invoiceId)))
  const filtered = $derived(
    available.filter((t) => projectFilter === 'all' || (projectFilter === 'none' ? !t.projectId : t.projectId === projectFilter)),
  )
  function group(tasks: Task[]) {
    const byProject = new Map<string | null, Task[]>()
    for (const task of tasks) byProject.set(task.projectId, [...(byProject.get(task.projectId) ?? []), task])
    return [...byProject.entries()]
      .map(([projectId, tasks]) => ({ project: app.project(projectId), tasks }))
      .sort((a, b) => (a.project?.name ?? '~').localeCompare(b.project?.name ?? '~'))
  }

  const groups = $derived(group(filtered))

  $effect(() => {
    dialog.showModal()
  })

  function toggleGroup(tasks: Task[]) {
    const all = tasks.every((t) => selected.has(t.id))
    for (const t of tasks) {
      if (all) selected.delete(t.id)
      else selected.add(t.id)
    }
  }

  async function add() {
    const ordered = group(available).flatMap((g) => g.tasks.filter((t) => selected.has(t.id)).map((t) => t.id))
    await app.addTasksToInvoice(invoiceId, ordered)
    dialog.close()
  }
</script>

<dialog class="modal" bind:this={dialog} {onclose}>
  <div class="modal-box bg-base-200 max-w-xl flex flex-col gap-3" data-testid="task-picker">
    <div class="flex items-center gap-3">
      <h3 class="font-semibold text-base">Add tasks</h3>
      <select class="select select-sm ml-auto w-48" bind:value={projectFilter} data-testid="picker-project">
        <option value="all">All projects</option>
        {#each app.projects as project (project.id)}
          <option value={project.id}>{project.name}</option>
        {/each}
        <option value="none">No project</option>
      </select>
    </div>
    <p class="text-xs opacity-60 -mt-1" data-testid="picker-remark">Only completed tasks with tracked time and meetings that happened are listed. A task can be on more than one invoice.</p>

    <div class="max-h-96 overflow-y-auto flex flex-col gap-3">
      {#each groups as group (group.project?.id ?? 'none')}
        <div>
          <button class="flex items-center gap-2 text-xs uppercase tracking-wide opacity-60 hover:opacity-100 mb-1" onclick={() => toggleGroup(group.tasks)}>
            {#if group.project}
              <span class="size-2 rounded-sm" style:background={group.project.color}></span>{group.project.name}
            {:else}
              <i class="ph ph-tray"></i>No project
            {/if}
          </button>
          {#each group.tasks as task (task.id)}
            <label class="flex items-center gap-3 px-2 py-1.5 rounded-md hover:bg-base-content/5 cursor-pointer" data-testid="picker-task" data-task-title={task.title}>
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={selected.has(task.id)}
                onchange={(e) => (e.currentTarget.checked ? selected.add(task.id) : selected.delete(task.id))}
              />
              {#if task.kind === 'meeting'}<i class="ph ph-users text-base opacity-60 shrink-0" data-testid="picker-meeting"></i>{/if}
              <span class="flex-1 truncate">{task.title}</span>
              {#if task.invoices.length}
                <span class="text-xs opacity-60 shrink-0 truncate max-w-40" data-testid="picker-task-invoices">
                  <i class="ph ph-receipt"></i> {task.invoices.map((i) => i.number).join(', ')}
                </span>
              {/if}
              <span class="text-xs tabular-nums opacity-60">{formatQuantity(Math.round(task.trackedMs / 36000) / 100)} h</span>
            </label>
          {/each}
        </div>
      {:else}
        <p class="py-8 text-center opacity-40" data-testid="picker-empty">No completed tasks to add</p>
      {/each}
    </div>

    <div class="modal-action mt-1">
      <button class="btn btn-sm btn-ghost" onclick={() => dialog.close()}>Cancel</button>
      <button class="btn btn-sm btn-neutral" disabled={selected.size === 0} data-testid="picker-add" onclick={add}>
        Add {selected.size || ''} {selected.size === 1 ? 'task' : 'tasks'}
      </button>
    </div>
  </div>
  <form method="dialog" class="modal-backdrop"><button>close</button></form>
</dialog>
