<script lang="ts">
  import type { RepeatFreq, RepeatRule } from '../../shared/types'

  let {
    repeat,
    until,
    min,
    prefix,
    onchange,
  }: { repeat: RepeatRule | null; until: string | null; min: string; prefix: string; onchange: (repeat: RepeatRule | null, until: string | null) => void } =
    $props()

  const units: Record<RepeatFreq, string> = { daily: 'day', weekdays: 'weekday', weekly: 'week', monthly: 'month', yearly: 'year' }
</script>

<label class="flex items-center gap-2 text-[13px] opacity-80 whitespace-nowrap">
  <i class="ph ph-arrows-clockwise text-base"></i>Repeat
  <select
    class="select select-sm text-[13px] ml-auto min-w-0 flex-1 max-w-40"
    value={repeat?.freq ?? ''}
    data-testid="{prefix}-repeat"
    onchange={(e) => {
      const freq = e.currentTarget.value as RepeatFreq | ''
      onchange(freq ? { freq, interval: repeat?.interval ?? 1, from: 'due' } : null, freq ? until : null)
    }}
  >
    <option value="">Never</option>
    <option value="daily">Daily</option>
    <option value="weekdays">Weekdays</option>
    <option value="weekly">Weekly</option>
    <option value="monthly">Monthly</option>
    <option value="yearly">Yearly</option>
  </select>
</label>
{#if repeat}
  {#if repeat.freq !== 'weekdays'}
    <div class="flex items-center justify-end gap-2 text-[13px] opacity-80 whitespace-nowrap">
      Every
      <input
        type="number"
        min="1"
        max="999"
        class="input input-sm text-[13px] w-14"
        value={repeat.interval}
        data-testid="{prefix}-repeat-interval"
        onchange={(e) => {
          const interval = Number(e.currentTarget.value)
          if (Number.isInteger(interval) && interval >= 1 && interval <= 999) onchange({ ...repeat, interval }, until)
          else e.currentTarget.value = String(repeat.interval)
        }}
      />
      <span class="w-14">{units[repeat.freq]}{repeat.interval === 1 ? '' : 's'}</span>
    </div>
  {/if}
  <label class="flex items-center gap-2 text-[13px] opacity-80 whitespace-nowrap">
    <i class="ph ph-calendar-x text-base"></i>Until
    <input
      type="date"
      class="input input-sm text-[13px] ml-auto min-w-0 flex-1 max-w-40"
      value={until ?? ''}
      {min}
      data-testid="{prefix}-repeat-until"
      onchange={(e) => onchange(repeat, e.currentTarget.value || null)}
    />
  </label>
{/if}
