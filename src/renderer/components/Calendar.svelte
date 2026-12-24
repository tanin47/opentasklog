<script lang="ts">
  import type { Task, TimeEntry } from '../../shared/types'
  import { api } from '../api'
  import { app, meetingStatus } from '../state.svelte'
  import { formatTime, startOfWeek, toDateInput } from '../format'

  const HOUR = 40
  const SNAP = 15
  const DAY_MS = 86400000
  const MIN_HEIGHT = 14
  const MIN_MINUTES = (MIN_HEIGHT / HOUR) * 60
  const JOIN_GAP_MINUTES = 20

  type Segment = {
    entry: TimeEntry
    task: Task
    startedAt: number
    endedAt: number
    start: number
    end: number
    trackedMs: number
    count: number
    lane: number
    lanes: number
  }
  type Piece = Omit<Segment, 'lane' | 'lanes'>
  type Drag =
    | { mode: 'create'; day: number; from: number; to: number }
    | { mode: 'move' | 'resize'; entry: TimeEntry; x: number; y: number; dayDelta: number; minuteDelta: number; moved: boolean }

  let weekStart = $state(startOfWeek())
  let entries = $state<TimeEntry[]>([])
  let drag = $state<Drag | null>(null)
  let body = $state<HTMLElement>()
  let scroller = $state<HTMLElement>()
  let header = $state<HTMLElement>()

  const dayStart = (index: number) => {
    const d = new Date(weekStart)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + index).getTime()
  }
  const days = $derived(Array.from({ length: 7 }, (_, i) => dayStart(i)))
  const weekEnd = $derived(dayStart(7))
  const today = $derived(toDateInput(app.now))
  const minutesOf = (ms: number, day: number) => (ms - day) / 60000

  $effect(() => {
    void app.version
    const from = weekStart
    const to = weekEnd
    api.listEntriesBetween(from, to).then((list) => {
      if (from === weekStart) entries = list
    })
  })

  $effect(() => {
    void app.extendMeetings(toDateInput(weekEnd - 1))
  })

  $effect(() => {
    if (scroller && body && header) scroller.scrollTop = body.offsetTop - header.offsetHeight + 8 * HOUR - 12
  })

  function join(pieces: Piece[]): Piece[] {
    const result: Piece[] = []
    const open = new Map<string, Piece>()
    for (const piece of [...pieces].sort((a, b) => a.start - b.start)) {
      const joinable = piece.task.kind === 'task' && piece.entry.endedAt !== null
      const group = joinable ? open.get(piece.task.id) : undefined
      if (group && piece.start - group.end < JOIN_GAP_MINUTES) {
        group.end = Math.max(group.end, piece.end)
        group.endedAt = Math.max(group.endedAt, piece.endedAt)
        group.trackedMs += piece.trackedMs
        group.count++
        continue
      }
      const copy = { ...piece }
      if (joinable) open.set(piece.task.id, copy)
      result.push(copy)
    }
    return result
  }

  function layout(pieces: Piece[]): Segment[] {
    const sorted = [...pieces].sort((a, b) => a.start - b.start || b.end - a.end)
    const result: Segment[] = []
    let cluster: Segment[] = []
    let laneEnds: number[] = []
    let clusterEnd = -Infinity
    const flush = () => {
      for (const s of cluster) s.lanes = laneEnds.length
      cluster = []
      laneEnds = []
    }
    for (const segment of sorted) {
      if (segment.start >= clusterEnd) flush()
      let lane = laneEnds.findIndex((end) => end <= segment.start)
      if (lane < 0) lane = laneEnds.push(0) - 1
      const end = Math.max(segment.end, segment.start + MIN_MINUTES)
      laneEnds[lane] = end
      clusterEnd = cluster.length ? Math.max(clusterEnd, end) : end
      const placed = { ...segment, lane, lanes: 1 }
      cluster.push(placed)
      result.push(placed)
    }
    flush()
    return result
  }

  function dragged(d: Extract<Drag, { entry: TimeEntry }>): { startedAt: number; endedAt: number } {
    const { startedAt } = d.entry
    const endedAt = d.entry.endedAt ?? app.now
    if (d.mode === 'move') {
      const shift = d.dayDelta * DAY_MS + d.minuteDelta * 60000
      return { startedAt: startedAt + shift, endedAt: endedAt + shift }
    }
    return { startedAt, endedAt: Math.max(startedAt + SNAP * 60000, endedAt + d.minuteDelta * 60000) }
  }

  function preview(entry: TimeEntry): { startedAt: number; endedAt: number } {
    if (drag && drag.mode !== 'create' && drag.entry.id === entry.id) return dragged(drag)
    return { startedAt: entry.startedAt, endedAt: entry.endedAt ?? app.now }
  }

  const segments = $derived.by(() => {
    const byDay: Piece[][] = days.map(() => [])
    for (const entry of entries) {
      const task = app.tasks.find((t) => t.id === entry.taskId)
      if (!task) continue
      const { startedAt, endedAt } = preview(entry)
      days.forEach((day, i) => {
        const next = i < 6 ? days[i + 1] : weekEnd
        if (startedAt >= next || endedAt <= day) return
        const from = Math.max(startedAt, day)
        const to = Math.min(endedAt, next)
        byDay[i].push({ entry, task, startedAt, endedAt, start: minutesOf(from, day), end: minutesOf(to, day), trackedMs: to - from, count: 1 })
      })
    }
    return byDay.map((pieces) => layout(join(pieces)))
  })

  const dueTasks = $derived(days.map((day) => app.tasks.filter((t) => t.kind === 'task' && t.dueDate === toDateInput(day))))

  const title = $derived.by(() => {
    const a = new Date(days[0])
    const b = new Date(days[6])
    const month = (d: Date) => d.toLocaleDateString([], { month: 'short' })
    const year = b.getFullYear() !== new Date(app.now).getFullYear() ? `, ${b.getFullYear()}` : ''
    return a.getMonth() === b.getMonth()
      ? `${month(a)} ${a.getDate()} – ${b.getDate()}${year}`
      : `${month(a)} ${a.getDate()} – ${month(b)} ${b.getDate()}${year}`
  })

  const formatDuration = (ms: number) => {
    const minutes = Math.round(ms / 60000)
    return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`
  }

  const snap = (minutes: number) => Math.round(minutes / SNAP) * SNAP
  const clampMinutes = (minutes: number) => Math.max(0, Math.min(24 * 60, minutes))

  function pointAt(e: PointerEvent): { day: number; minutes: number } {
    const rect = body!.getBoundingClientRect()
    const day = Math.max(0, Math.min(6, Math.floor(((e.clientX - rect.left) / rect.width) * 7)))
    return { day, minutes: clampMinutes(((e.clientY - rect.top) / HOUR) * 60) }
  }

  function startCreate(e: PointerEvent) {
    if (e.button !== 0) return
    const { day, minutes } = pointAt(e)
    const from = Math.floor(minutes / SNAP) * SNAP
    drag = { mode: 'create', day, from, to: from }
    track()
  }

  const draggable = (task: Task) => task.kind === 'meeting' && !task.source && meetingStatus(task, app.now) !== 'canceled'

  function startBlock(e: PointerEvent, entry: TimeEntry, task: Task, resize: boolean) {
    if (e.button !== 0) return
    e.stopPropagation()
    if (!draggable(task)) {
      app.select(task)
      return
    }
    drag = { mode: resize ? 'resize' : 'move', entry, x: e.clientX, y: e.clientY, dayDelta: 0, minuteDelta: 0, moved: false }
    track()
  }

  function track() {
    const move = (e: PointerEvent) => {
      if (!drag) return
      if (drag.mode === 'create') {
        drag.to = snap(pointAt(e).minutes)
        return
      }
      const rect = body!.getBoundingClientRect()
      const minuteDelta = snap(((e.clientY - drag.y) / HOUR) * 60)
      const dayDelta = drag.mode === 'move' ? Math.round((e.clientX - drag.x) / (rect.width / 7)) : 0
      if (minuteDelta !== drag.minuteDelta || dayDelta !== drag.dayDelta) drag.moved = true
      drag.minuteDelta = minuteDelta
      drag.dayDelta = dayDelta
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      const done = drag
      drag = null
      if (!done) return
      if (done.mode === 'create') {
        const from = Math.min(done.from, done.to)
        const to = Math.abs(done.to - done.from) < SNAP ? Math.min(from + 60, 24 * 60) : Math.max(done.from, done.to)
        app.meetingDialog = { startedAt: days[done.day] + from * 60000, endedAt: days[done.day] + to * 60000 }
        return
      }
      if (!done.moved) {
        const task = app.tasks.find((t) => t.id === done.entry.taskId)
        if (task) app.select(task)
        return
      }
      const { startedAt, endedAt } = dragged(done)
      void app.updateEntry(done.entry.id, startedAt, endedAt)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  function newMeeting() {
    const next = Math.ceil(app.now / 3600000) * 3600000
    const inWeek = next >= weekStart && next < weekEnd
    const startedAt = inWeek ? next : days[0] + 9 * 3600000
    app.meetingDialog = { startedAt, endedAt: startedAt + 3600000 }
  }

  function shiftWeek(weeks: number) {
    const d = new Date(weekStart)
    weekStart = new Date(d.getFullYear(), d.getMonth(), d.getDate() + weeks * 7).getTime()
  }

  const nowTop = $derived(((app.now - new Date(app.now).setHours(0, 0, 0, 0)) / 3600000) * HOUR)
  const todayIndex = $derived(days.findIndex((d) => toDateInput(d) === today))
</script>

{#snippet block(s: Segment)}
  {@const status = meetingStatus(s.task, app.now)}
  {@const color = app.project(s.task.projectId)?.color ?? 'var(--color-base-content)'}
  {@const running = s.entry.endedAt === null}
  <div
    class={[
      'absolute rounded-md px-1.5 py-0.5 overflow-hidden text-xs leading-tight select-none border-l-[3px]',
      running && 'border-success bg-success/15 text-success',
      draggable(s.task) ? 'cursor-grab' : 'cursor-pointer',
      status === 'canceled' && 'opacity-40 line-through',
      status === 'review' && 'outline outline-dashed outline-1 -outline-offset-1 outline-base-content/40',
      app.selectedTaskId === s.task.id && 'ring-2 ring-base-content/50',
      drag && drag.mode !== 'create' && drag.entry.id === s.entry.id && 'shadow-lg z-10',
    ]}
    style:top="{(s.start / 60) * HOUR}px"
    style:height="{Math.max(((s.end - s.start) / 60) * HOUR, MIN_HEIGHT)}px"
    style:left="calc({(s.lane / s.lanes) * 100}% + 2px)"
    style:width="calc({100 / s.lanes}% - 4px)"
    style:border-left-color={running ? undefined : color}
    style:background={running ? undefined : `color-mix(in oklab, ${color} ${s.task.kind === 'meeting' ? 40 : 14}%, transparent)`}
    title={s.count > 1 ? `${s.task.title}\n${formatDuration(s.trackedMs)} tracked in ${s.count} entries` : s.task.title}
    data-testid="calendar-block"
    data-title={s.task.title}
    data-count={s.count}
    data-kind={s.task.kind}
    data-repeat={s.task.repeat ? s.task.repeat.freq : undefined}
    data-source={s.task.source ?? undefined}
    data-status={status ?? (running ? 'running' : 'tracked')}
    onpointerdown={(e) => startBlock(e, s.entry, s.task, false)}
  >
    <div class="flex items-center gap-1 font-medium truncate">
      {#if s.task.kind === 'meeting'}<i class="ph ph-users text-sm shrink-0"></i>{/if}
      <span class="truncate">{s.task.title}</span>
      {#if s.task.kind === 'meeting' && s.task.repeat}<i class="ph ph-arrows-clockwise text-sm shrink-0 opacity-70 ml-auto"></i>{/if}
    </div>
    <div class="opacity-70 tabular-nums truncate" data-testid="calendar-block-time">
      {formatTime(s.startedAt)} – {running ? 'now' : formatTime(s.endedAt)}
    </div>
    {#if s.count > 1}
      <div class="opacity-70 tabular-nums truncate" data-testid="calendar-block-summary">{formatDuration(s.trackedMs)} · {s.count} entries</div>
    {/if}
    {#if draggable(s.task)}
      <div
        class="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize"
        data-testid="calendar-block-resize"
        onpointerdown={(e) => startBlock(e, s.entry, s.task, true)}
      ></div>
    {/if}
  </div>
{/snippet}

<div class="h-full flex flex-col" data-testid="calendar">
  <div class="shrink-0 flex items-center gap-1 p-3 pb-2">
    <h1 class="text-xl font-semibold mr-2" data-testid="view-title">Calendar</h1>
    <span class="text-[13px] opacity-60 tabular-nums mr-2" data-testid="calendar-range">{title}</span>
    <button class="btn btn-ghost btn-sm btn-square" title="Previous week" data-testid="calendar-prev" onclick={() => shiftWeek(-1)}>
      <i class="ph ph-caret-left text-base"></i>
    </button>
    <button class="btn btn-ghost btn-sm text-[13px]" data-testid="calendar-today" onclick={() => (weekStart = startOfWeek())}>Today</button>
    <button class="btn btn-ghost btn-sm btn-square" title="Next week" data-testid="calendar-next" onclick={() => shiftWeek(1)}>
      <i class="ph ph-caret-right text-base"></i>
    </button>
    <button class="btn btn-ghost btn-sm text-[13px] ml-auto" data-testid="new-meeting" onclick={newMeeting}>
      <i class="ph ph-plus text-base"></i>Meeting
    </button>
  </div>

  <div class="relative flex-1 min-h-0 overflow-y-scroll" bind:this={scroller}>
    <div class="sticky top-0 z-20 grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] bg-base-100 border-b border-base-content/10" bind:this={header}>
      <div></div>
      {#each days as day, i (day)}
        {@const d = new Date(day)}
        <div class={['px-1.5 py-1 border-l border-base-content/10 text-xs', i === todayIndex ? 'font-semibold' : 'opacity-60']} data-testid="calendar-day-header">
          {d.toLocaleDateString([], { weekday: 'short' })} {d.getDate()}
        </div>
      {/each}
    </div>

    <div class="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-base-content/10">
      <div class="text-[10px] opacity-40 text-right pr-1.5 pt-1">Due</div>
      {#each dueTasks as tasks, i (days[i])}
        <div class="min-h-6 p-0.5 flex flex-col gap-0.5 border-l border-base-content/10 min-w-0" data-testid="calendar-due" data-date={toDateInput(days[i])}>
          {#each tasks as task (task.id)}
            <button
              class={['block px-1 rounded text-xs text-left truncate bg-base-content/5 hover:bg-base-content/10 cursor-pointer', task.doneAt && 'line-through opacity-50']}
              data-testid="calendar-due-task"
              data-title={task.title}
              onclick={() => app.select(task)}
            >
              {task.title}
            </button>
          {/each}
        </div>
      {/each}
    </div>

    <div class="grid grid-cols-[3rem_minmax(0,1fr)]">
      <div class="relative" style:height="{24 * HOUR}px">
        {#each Array.from({ length: 23 }, (_, h) => h + 1) as h (h)}
          <span class="absolute right-1.5 -translate-y-1/2 text-[10px] opacity-40 tabular-nums" style:top="{h * HOUR}px">
            {new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })}
          </span>
        {/each}
      </div>
      <div
        class="relative grid grid-cols-7 cursor-crosshair"
        style:height="{24 * HOUR}px"
        style:background-image="repeating-linear-gradient(to bottom, transparent 0 {HOUR - 1}px, color-mix(in oklab, var(--color-base-content) 8%, transparent) {HOUR - 1}px {HOUR}px)"
        bind:this={body}
        onpointerdown={startCreate}
        data-testid="calendar-body"
      >
        {#each segments as daySegments, i (days[i])}
          <div class={['relative border-l border-base-content/10', i === todayIndex && 'bg-base-content/[0.03]']} data-testid="calendar-day" data-date={toDateInput(days[i])}>
            {#each daySegments as s (s.entry.id)}
              {@render block(s)}
            {/each}
            {#if drag?.mode === 'create' && drag.day === i && drag.to !== drag.from}
              <div
                class="absolute inset-x-0.5 rounded-md border border-dashed border-base-content/40 bg-base-content/5 pointer-events-none"
                style:top="{(Math.min(drag.from, drag.to) / 60) * HOUR}px"
                style:height="{(Math.abs(drag.to - drag.from) / 60) * HOUR}px"
                data-testid="calendar-draft"
              ></div>
            {/if}
            {#if i === todayIndex}
              <div class="absolute inset-x-0 h-px bg-error pointer-events-none" style:top="{nowTop}px" data-testid="calendar-now"></div>
            {/if}
          </div>
        {/each}
      </div>
    </div>
  </div>
</div>
