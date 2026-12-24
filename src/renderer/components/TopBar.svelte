<script lang="ts">
  import { app, DATE_VIEWS, viewKey, type View } from '../state.svelte'
  import AppMenu from './AppMenu.svelte'
  import WindowControls from './WindowControls.svelte'

  let { sidebarCollapsed, onexpand, windowControls }: { sidebarCollapsed: boolean; onexpand: () => void; windowControls: boolean } = $props()

  const mac = window.opentasklog.platform === 'darwin'

  function label(view: View): { text: string; icon: string | null; color: string | null; count?: number } {
    if (view.kind === 'inbox') return { text: 'Inbox', icon: 'ph-tray', color: null }
    if (view.kind === 'all') return { text: 'All tasks', icon: 'ph-list-checks', color: null }
    if (view.kind === 'calendar') return { text: 'Calendar', icon: 'ph-calendar-blank', color: null }
    if (view.kind === 'invoices') return { text: 'Invoices', icon: 'ph-receipt', color: null }
    if (view.kind === 'timesheet') return { text: 'Timesheet', icon: 'ph-clock', color: null }
    if (view.kind === 'files') return { text: 'Files', icon: 'ph-paperclip', color: null }
    if (view.kind === 'invoice') return { text: app.invoice(view.invoiceId)?.number ?? '', icon: 'ph-file-text', color: null }
    if (view.kind !== 'project') {
      const dateView = DATE_VIEWS.find((d) => d.kind === view.kind)
      return { text: dateView?.label ?? '', icon: dateView?.icon ?? null, color: null, count: dateView && app.dateViewCount(dateView.kind) }
    }
    const p = app.project(view.projectId)
    return { text: p?.name ?? '', icon: null, color: p?.color ?? null }
  }

  let tabsEl: HTMLDivElement | undefined = $state()
  let menu = $state<{ index: number; x: number; y: number } | null>(null)

  $effect(() => {
    const elements = tabsEl?.querySelectorAll('[data-testid="tab"]')
    if (app.tabs.length) elements?.[app.activeTab]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })

  function scrollTabs(e: WheelEvent) {
    if (!tabsEl || e.deltaY === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
    tabsEl.scrollLeft += e.deltaY
    e.preventDefault()
  }

  function openMenu(e: MouseEvent, index: number) {
    e.preventDefault()
    menu = { index, x: e.clientX, y: e.clientY }
  }

  function runMenu(action: (index: number) => void) {
    if (!menu) return
    action(menu.index)
    menu = null
  }

  function closeMenuOnOutsideClick(e: MouseEvent) {
    if (menu && !(e.target as HTMLElement).closest('[data-testid="tab-menu"]')) menu = null
  }
</script>

<svelte:window
  onclick={closeMenuOnOutsideClick}
  oncontextmenu={closeMenuOnOutsideClick}
  onkeydown={(e) => e.key === 'Escape' && (menu = null)}
  onblur={() => (menu = null)}
  onresize={() => (menu = null)}
/>

<header
  class={['h-9 shrink-0 flex items-stretch bg-base-300 border-b border-base-content/10', sidebarCollapsed && mac && 'pl-20']}
  style="-webkit-app-region: drag"
>
  <div class="flex items-center px-1 shrink-0 border-r border-base-content/10" style="-webkit-app-region: no-drag">
    {#if sidebarCollapsed && !mac}<AppMenu />{/if}
    {#if sidebarCollapsed}
      <button class="btn btn-ghost btn-sm btn-square rounded-none opacity-60 hover:opacity-100" title="Show sidebar" data-testid="expand-sidebar" onclick={onexpand}>
        <i class="ph ph-sidebar-simple text-lg"></i>
      </button>
    {/if}
    <button
      class="btn btn-ghost btn-xs btn-square rounded-none opacity-60 hover:opacity-100 disabled:bg-transparent disabled:opacity-100 disabled:text-base-content/25"
      title="Back"
      data-testid="nav-back"
      disabled={!app.canGoBack}
      onclick={() => app.goBack()}
    >
      <i class="ph ph-arrow-left text-sm"></i>
    </button>
    <button
      class="btn btn-ghost btn-xs btn-square rounded-none opacity-60 hover:opacity-100 disabled:bg-transparent disabled:opacity-100 disabled:text-base-content/25"
      title="Forward"
      data-testid="nav-forward"
      disabled={!app.canGoForward}
      onclick={() => app.goForward()}
    >
      <i class="ph ph-arrow-right text-sm"></i>
    </button>
  </div>
  <div
    class="flex items-stretch min-w-0 -mb-px overflow-x-auto [scrollbar-width:none]"
    data-testid="tabs"
    bind:this={tabsEl}
    onwheel={scrollTabs}
    onscroll={() => (menu = null)}
  >
    {#each app.tabs as view, i (viewKey(view))}
      {@const tab = label(view)}
      {@const active = i === app.activeTab}
      {@const running = app.isRunningIn(view)}
      <div
        class={[
          'group flex items-center gap-1.5 pl-2.5 pr-1 text-xs whitespace-nowrap shrink-0 border-r border-base-content/10 cursor-pointer',
          active ? 'bg-base-100' : 'text-base-content/60 hover:text-base-content hover:bg-base-content/5',
        ]}
        style="-webkit-app-region: no-drag"
        data-testid="tab"
        data-tab={tab.text}
        data-active={active}
        data-running={running}
        onclick={() => app.activate(i)}
        onauxclick={(e) => e.button === 1 && app.closeTab(i)}
        oncontextmenu={(e) => { e.stopPropagation(); openMenu(e, i) }}
      >
        {#if tab.icon}<i class="ph {tab.icon} text-sm opacity-70"></i>{/if}
        {#if tab.color}<span class="size-2 shrink-0" style:background={tab.color}></span>{/if}
        <span class="flex-1">{tab.text}</span>
        {#if tab.count}<span class="tabular-nums opacity-50" data-testid="tab-count">{tab.count}</span>{/if}
        {#if running}<span class="size-1.5 rounded-full bg-success shrink-0" data-testid="running-indicator"></span>{/if}
        <button
          class={['btn btn-ghost btn-xs btn-square rounded-none', !active && 'invisible group-hover:visible']}
          title="Close tab"
          data-testid="tab-close"
          onclick={(e) => { e.stopPropagation(); app.closeTab(i) }}
        >
          <i class="ph ph-x text-xs"></i>
        </button>
      </div>
    {/each}
  </div>
  {#if windowControls && !mac}
    <div class="flex-1 min-w-4"></div>
    <WindowControls />
  {/if}
</header>

{#if menu}
  <div
    class="fixed z-50 w-40 rounded-lg border border-base-content/10 bg-base-200 shadow-lg p-1 text-xs"
    style:left="{Math.min(menu.x, window.innerWidth - 168)}px"
    style:top="{menu.y}px"
    data-testid="tab-menu"
  >
    <button class="w-full text-left rounded-md px-2 py-1.5 hover:bg-base-300" data-testid="tab-menu-close" onclick={() => runMenu((i) => app.closeTab(i))}>Close</button>
    <button
      class="w-full text-left rounded-md px-2 py-1.5 hover:bg-base-300 disabled:opacity-40 disabled:hover:bg-transparent"
      data-testid="tab-menu-close-others"
      disabled={app.tabs.length < 2}
      onclick={() => runMenu((i) => app.closeOtherTabs(i))}
    >Close others</button>
    <button class="w-full text-left rounded-md px-2 py-1.5 hover:bg-base-300" data-testid="tab-menu-close-all" onclick={() => runMenu(() => app.closeAllTabs())}>Close all</button>
  </div>
{/if}
