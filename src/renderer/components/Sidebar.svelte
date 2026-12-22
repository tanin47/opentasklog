<script lang="ts">
  import { app, DATE_VIEWS, sameView, type View } from '../state.svelte'
  import AppMenu from './AppMenu.svelte'

  let { width, oncollapse }: { width: number; oncollapse: () => void } = $props()

  const mac = window.opentasklog.platform === 'darwin'
  const isActive = (view: View) => sameView(app.view, view)
</script>

{#snippet nav(view: View, label: string, testid: string, icon: string | null, color: string | null, detail: string)}
  {@const running = app.isRunningIn(view)}
  <button
    class={['flex items-center gap-2 px-2 py-1 text-[13px] rounded-md text-left w-full hover:bg-base-content/5', isActive(view) && 'bg-base-content/10 font-medium']}
    data-testid={testid}
    data-running={running}
    onclick={() => app.show(view)}
  >
    {#if icon}<i class="ph {icon} text-sm opacity-70"></i>{/if}
    {#if color}<span class="size-2.5 rounded-sm shrink-0" style:background={color}></span>{/if}
    <span class="truncate flex-1">{label}</span>
    {#if running}<span class="size-1.5 rounded-full bg-success shrink-0" data-testid="running-indicator"></span>{/if}
    {#if detail}<span class={['text-xs tabular-nums', running ? 'text-success' : 'opacity-50']}>{detail}</span>{/if}
  </button>
{/snippet}

<aside style:width="{width}px" class="shrink-0 bg-base-200 border-r border-base-content/10 flex flex-col" data-testid="sidebar">
  <div class={['h-9 shrink-0 flex items-center justify-end pr-2', mac ? 'pl-20' : 'pl-2']} style="-webkit-app-region: drag">
    {#if !mac}<div class="mr-auto"><AppMenu /></div>{/if}
    <button class="btn btn-ghost btn-sm btn-square opacity-60 hover:opacity-100" title="Collapse sidebar" data-testid="collapse-sidebar" style="-webkit-app-region: no-drag" onclick={oncollapse}>
      <i class="ph ph-sidebar-simple text-lg"></i>
    </button>
  </div>

  <div class="flex-1 min-h-0 flex flex-col gap-0.5 p-2 pt-0 overflow-y-auto">
    {@render nav({ kind: 'inbox' }, 'Inbox', 'nav-inbox', 'ph-tray', null, app.inboxCount ? String(app.inboxCount) : '')}
    {#each DATE_VIEWS as d (d.kind)}
      {@const count = app.dateViewCount(d.kind)}
      {@render nav({ kind: d.kind }, d.label, `nav-${d.kind}`, d.icon, null, count ? String(count) : '')}
    {/each}
    {@render nav({ kind: 'all' }, 'All tasks', 'nav-all', 'ph-list-checks', null, '')}
    {@render nav({ kind: 'calendar' }, 'Calendar', 'nav-calendar', 'ph-calendar-blank', null, app.reviewCount ? String(app.reviewCount) : '')}
    {@render nav({ kind: 'timesheet' }, 'Timesheet', 'nav-timesheet', 'ph-clock', null, '')}
    {@render nav({ kind: 'invoices' }, 'Invoices', 'nav-invoices', 'ph-receipt', null, app.invoices.length ? String(app.invoices.length) : '')}
    {@render nav({ kind: 'files' }, 'Files', 'nav-files', 'ph-paperclip', null, app.attachmentCount ? String(app.attachmentCount) : '')}

    <div class="flex items-center justify-between pl-2 pt-4 pb-1 text-xs uppercase tracking-wide opacity-50">
      Projects
      <button class="btn btn-ghost btn-xs btn-square" title="New project" data-testid="new-project" onclick={() => (app.projectDialog = { project: null })}>
        <i class="ph ph-plus text-base"></i>
      </button>
    </div>
    {#each app.projects as project (project.id)}
      {@render nav({ kind: 'project', projectId: project.id }, project.name, `nav-project-${project.name}`, null, project.color, '')}
    {:else}
      <p class="px-2 text-xs opacity-40">No projects yet</p>
    {/each}
  </div>

  <div class="shrink-0 p-2 border-t border-base-content/10">
    <button
      class="flex items-center gap-2 px-2 py-1 text-[13px] rounded-md text-left w-full hover:bg-base-content/5 opacity-70"
      data-testid="open-settings"
      onclick={() => (app.settingsOpen = true)}
    >
      <i class="ph ph-gear text-sm"></i>Settings
    </button>
  </div>
</aside>
