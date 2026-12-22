<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { Priority, Task } from '../../shared/types'
  import { addDays, app } from '../state.svelte'
  import { startOfWeek } from '../format'

  let { task, x, y, onclose }: { task: Task; x: number; y: number; onclose: () => void } = $props()

  let menu = $state<HTMLElement>()
  let left = $state(0)
  let top = $state(0)
  let projectsOpen = $state(false)
  let confirmingDelete = $state(false)
  const submenuLeft = $derived(left + 200 + 208 > window.innerWidth)

  const priorities: { value: Priority; label: string; color: string }[] = [
    { value: 0, label: 'None', color: 'opacity-20' },
    { value: 1, label: 'Low', color: 'opacity-50' },
    { value: 2, label: 'Medium', color: 'text-info' },
    { value: 3, label: 'High', color: 'text-error' },
  ]

  const dates = $derived(
    [
      { id: 'today', label: 'Today', value: addDays(app.now, 0) },
      { id: 'tomorrow', label: 'Tomorrow', value: addDays(app.now, 1) },
      { id: '2-days', label: 'In 2 days', value: addDays(app.now, 2) },
      { id: '3-days', label: 'In 3 days', value: addDays(app.now, 3) },
      { id: 'next-week', label: 'Next week', value: addDays(startOfWeek(app.now), 7) },
    ].map((d) => ({ ...d, weekday: new Date(`${d.value}T00:00`).toLocaleDateString([], { weekday: 'short' }) })),
  )

  $effect(() => {
    if (!menu) return
    left = Math.max(4, Math.min(x, window.innerWidth - menu.offsetWidth - 4))
    top = Math.max(4, Math.min(y, window.innerHeight - menu.offsetHeight - 4))
  })

  $effect(() => {
    const close = (e: Event) => {
      if (!(e.target instanceof Node && menu?.contains(e.target))) onclose()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onclose()
    window.addEventListener('mousedown', close, true)
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', key)
    window.addEventListener('blur', onclose)
    return () => {
      window.removeEventListener('mousedown', close, true)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', key)
      window.removeEventListener('blur', onclose)
    }
  })

  function update(patch: Parameters<typeof app.updateTask>[1]) {
    app.updateTask(task.id, patch)
    onclose()
  }

  function setDue(value: string) {
    update(task.startDate && task.startDate > value ? { startDate: null, dueDate: value } : { dueDate: value })
  }
</script>

{#snippet item(testid: string, onclick: () => void, content: Snippet, extra = '')}
  <button class={['w-full flex items-center gap-2 px-2 py-1 rounded text-left cursor-pointer hover:bg-base-content/10', extra]} data-testid={testid} {onclick}>
    {@render content()}
  </button>
{/snippet}

<div
  bind:this={menu}
  class="fixed z-50 w-50 p-1 rounded-field border border-base-content/10 bg-base-100 shadow-[0_4px_12px_rgb(0_0_0/0.2)] text-[13px]"
  style:left="{left}px"
  style:top="{top}px"
  data-testid="task-menu"
  oncontextmenu={(e) => e.preventDefault()}
>
  <div class="flex items-center gap-1 px-2 py-1">
    <span class="opacity-60 mr-auto">Priority</span>
    {#each priorities as p (p.value)}
      <button
        class={['btn btn-ghost btn-xs btn-square', task.priority === p.value && 'bg-base-content/10']}
        title={p.label}
        data-testid="task-menu-priority-{p.value}"
        onclick={() => update({ priority: p.value })}
      >
        <i class={['ph ph-flag text-sm', p.color]}></i>
      </button>
    {/each}
  </div>

  <div class="my-1 border-t border-base-content/10"></div>

  {#if task.kind === 'task'}
    {#each dates as d (d.id)}
      {#snippet dateContent()}
        <i class="ph ph-calendar-blank text-sm opacity-70"></i>{d.label}<span class="ml-auto text-xs opacity-50">{d.weekday}</span>
      {/snippet}
      {@render item(`task-menu-date-${d.id}`, () => setDue(d.value), dateContent, task.dueDate === d.value ? 'font-semibold' : '')}
    {/each}
    {#if task.dueDate}
      {#snippet clearContent()}<i class="ph ph-calendar-x text-sm opacity-70"></i>Clear date{/snippet}
      {@render item('task-menu-date-clear', () => update({ startDate: null, dueDate: null }), clearContent)}
    {/if}

    <div class="my-1 border-t border-base-content/10"></div>
  {/if}

  <div class="relative" role="none" onmouseenter={() => (projectsOpen = true)} onmouseleave={() => (projectsOpen = false)}>
    {#snippet projectContent()}
      <i class="ph ph-folder text-sm opacity-70"></i>Project<i class="ph ph-caret-right text-sm ml-auto opacity-50"></i>
    {/snippet}
    {@render item('task-menu-project', () => (projectsOpen = true), projectContent, projectsOpen ? 'bg-base-content/10' : '')}
    {#if projectsOpen}
      <div
        class={[
          'absolute -top-1 w-52 max-h-72 overflow-y-auto p-1 rounded-field border border-base-content/10 bg-base-100 shadow-[0_4px_12px_rgb(0_0_0/0.2)]',
          submenuLeft ? 'right-full mr-1' : 'left-full ml-1',
        ]}
        data-testid="task-menu-projects"
      >
        {#snippet noProject()}
          <span class="size-2.5 shrink-0 rounded-sm border border-base-content/30"></span>No project
        {/snippet}
        {@render item('task-menu-project-option', () => update({ projectId: null }), noProject, task.projectId === null ? 'font-semibold' : '')}
        {#each app.projects as p (p.id)}
          {#snippet projectOption()}
            <span class="size-2.5 shrink-0 rounded-sm" style:background={p.color}></span><span class="truncate">{p.name}</span>
          {/snippet}
          {@render item('task-menu-project-option', () => update({ projectId: p.id }), projectOption, task.projectId === p.id ? 'font-semibold' : '')}
        {/each}
      </div>
    {/if}
  </div>

  <div class="my-1 border-t border-base-content/10"></div>

  {#snippet deleteContent()}<i class="ph ph-trash text-sm"></i>{confirmingDelete ? 'Click again to delete' : 'Delete'}{/snippet}
  {@render item(
    'task-menu-delete',
    () => {
      if (!confirmingDelete) return (confirmingDelete = true)
      app.deleteTask(task.id)
      onclose()
    },
    deleteContent,
    'text-error',
  )}
</div>
