<script lang="ts">
  import { untrack } from 'svelte'
  import './assets/phosphor/regular/style.css'
  import './app.css'
  import { app } from './state.svelte'
  import TopBar from './components/TopBar.svelte'
  import StatusBar from './components/StatusBar.svelte'
  import Sidebar from './components/Sidebar.svelte'
  import TaskList from './components/TaskList.svelte'
  import InvoiceList from './components/InvoiceList.svelte'
  import InvoiceEditor from './components/InvoiceEditor.svelte'
  import FilesList from './components/FilesList.svelte'
  import Timesheet from './components/Timesheet.svelte'
  import Calendar from './components/Calendar.svelte'
  import MeetingDialog from './components/MeetingDialog.svelte'
  import TaskDetail from './components/TaskDetail.svelte'
  import ProjectDialog from './components/ProjectDialog.svelte'
  import AwayDialog from './components/AwayDialog.svelte'
  import SettingsDialog from './components/SettingsDialog.svelte'
  import SetupRequiredDialog from './components/SetupRequiredDialog.svelte'
  import NotificationsDialog from './components/NotificationsDialog.svelte'
  import SendToMercuryDialog from './components/SendToMercuryDialog.svelte'
  import AboutDialog from './components/AboutDialog.svelte'
  import Resizer from './components/Resizer.svelte'
  import { loadFlag, loadWidth, saveFlag } from './panels'

  const SIDEBAR = { min: 160, max: 400, default: 224, key: 'sidebarWidth' }
  const DETAIL = { min: 260, max: 640, default: 320, key: 'detailWidth' }
  const MAIN_MIN = 320

  let sidebarWidth = $state(loadWidth(SIDEBAR.key, SIDEBAR.default, SIDEBAR.min, SIDEBAR.max))
  let detailWidth = $state(loadWidth(DETAIL.key, DETAIL.default, DETAIL.min, DETAIL.max))
  let windowWidth = $state(window.innerWidth)
  let sidebarCollapsed = $state(loadFlag('sidebarCollapsed'))

  function setSidebarCollapsed(value: boolean) {
    sidebarCollapsed = value
    saveFlag('sidebarCollapsed', value)
  }

  const detailOpen = $derived(!!app.selectedTask)
  const sidebarMax = $derived(Math.max(SIDEBAR.min, Math.min(SIDEBAR.max, windowWidth - MAIN_MIN - (detailOpen ? detailWidth : 0))))
  const detailMax = $derived(Math.max(DETAIL.min, Math.min(DETAIL.max, windowWidth - MAIN_MIN - (sidebarCollapsed ? 0 : sidebarWidth))))

  void app.refresh()

  $effect(() => {
    const view = app.view
    const taskId = app.selectedTaskId
    untrack(() => app.recordLocation(view, taskId))
  })

  const mac = window.opentasklog.platform === 'darwin'

  function onkeydown(e: KeyboardEvent) {
    const editing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
    if (mac ? e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey : e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && !editing) {
      const back = mac ? e.key === '[' : e.key === 'ArrowLeft'
      const forward = mac ? e.key === ']' : e.key === 'ArrowRight'
      if (back || forward) {
        e.preventDefault()
        if (back) app.goBack()
        else app.goForward()
        return
      }
    }
    if (e.key === 'Escape' && app.selectedTaskId && !editing) {
      app.select(null)
    }
  }

  function onmouseup(e: MouseEvent) {
    if (e.button === 3) app.goBack()
    if (e.button === 4) app.goForward()
  }
</script>

<svelte:window {onkeydown} {onmouseup} bind:innerWidth={windowWidth} />

<div class="h-screen flex flex-col bg-base-100 text-base-content text-sm">
  <div class="flex flex-1 min-h-0">
    {#if !sidebarCollapsed}
      <Sidebar width={Math.min(sidebarWidth, sidebarMax)} oncollapse={() => setSidebarCollapsed(true)} />
      <Resizer bind:width={sidebarWidth} min={SIDEBAR.min} max={sidebarMax} edge="right" defaultWidth={SIDEBAR.default} storageKey={SIDEBAR.key} testid="resize-sidebar" />
    {/if}
    <div class="flex-1 min-w-0 flex flex-col">
      <TopBar {sidebarCollapsed} onexpand={() => setSidebarCollapsed(false)} windowControls={!app.selectedTask} />
      <main class="flex-1 min-h-0 overflow-y-auto">
        {#if app.view?.kind === 'invoices'}
          <InvoiceList />
        {:else if app.view?.kind === 'timesheet'}
          <Timesheet />
        {:else if app.view?.kind === 'calendar'}
          <Calendar />
        {:else if app.view?.kind === 'files'}
          <FilesList />
        {:else if app.view?.kind === 'invoice'}
          {#key app.view.invoiceId}
            <InvoiceEditor invoiceId={app.view.invoiceId} />
          {/key}
        {:else}
          <TaskList />
        {/if}
      </main>
    </div>
    {#if app.selectedTask}
      <Resizer bind:width={detailWidth} min={DETAIL.min} max={detailMax} edge="left" defaultWidth={DETAIL.default} storageKey={DETAIL.key} testid="resize-detail" />
      {#key app.selectedTask.id}
        <TaskDetail task={app.selectedTask} width={Math.min(detailWidth, detailMax)} />
      {/key}
    {/if}
  </div>
  <StatusBar />
  <ProjectDialog />
  <MeetingDialog />
  <AwayDialog />
  <SettingsDialog />
  <SetupRequiredDialog />
  <NotificationsDialog />
  <SendToMercuryDialog />
  <AboutDialog />
  {#if app.error}
    <div class="toast toast-end">
      <div class="alert bg-base-300 border-error/40 text-sm" data-testid="error">
        <i class="ph ph-warning-circle text-base text-error"></i>
        <span>{app.error}</span>
        <button class="btn btn-ghost btn-xs btn-square" title="Dismiss" onclick={() => (app.error = null)}>
          <i class="ph ph-x text-base"></i>
        </button>
      </div>
    </div>
  {/if}
</div>
