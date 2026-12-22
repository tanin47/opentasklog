<script lang="ts">
  import { untrack } from 'svelte'
  import type { InvoiceItem } from '../../shared/types'
  import { app } from '../state.svelte'
  import { formatMoney, formatPlainMoney, formatQuantity, lineAmountMicros, parseMoney } from '../format'

  let { item }: { item: InvoiceItem } = $props()

  let description = $state(untrack(() => item.description))
  let quantity = $state(untrack(() => formatQuantity(item.quantity)))
  let rate = $state(untrack(() => formatPlainMoney(item.unitPriceMicros)))

  const parsedQuantity = $derived(Number(quantity.trim() === '' ? NaN : quantity))
  const parsedRateMicros = $derived(parseMoney(rate))
  const amount = $derived(
    item.taskId ? lineAmountMicros(item.quantity, item.unitPriceMicros) : Number.isFinite(parsedQuantity) && Number.isFinite(parsedRateMicros) ? lineAmountMicros(parsedQuantity, parsedRateMicros) : null,
  )
  const task = $derived(app.tasks.find((t) => t.id === item.taskId) ?? null)
  const otherInvoices = $derived(task?.invoices.filter((i) => i.id !== item.invoiceId) ?? [])

  function saveDescription() {
    if (description !== item.description) app.updateInvoiceItem(item.id, { description })
  }

  function saveQuantity() {
    if (!Number.isFinite(parsedQuantity)) {
      quantity = formatQuantity(item.quantity)
      return
    }
    quantity = formatQuantity(parsedQuantity)
    const rounded = Number(quantity)
    if (rounded !== item.quantity) app.updateInvoiceItem(item.id, { quantity: rounded })
  }

  function saveRate() {
    if (!Number.isFinite(parsedRateMicros)) {
      rate = formatPlainMoney(item.unitPriceMicros)
      return
    }
    rate = formatPlainMoney(parsedRateMicros)
    if (parsedRateMicros !== item.unitPriceMicros) app.updateInvoiceItem(item.id, { unitPriceMicros: parsedRateMicros })
  }

  const locked = 'Comes from the task. Click to edit the task and its time.'
  const field = 'bg-transparent px-1.5 py-0.5 border border-transparent hover:border-base-content/15 focus:border-base-content/30 focus:bg-base-100 outline-none'

  const blurOnEnter = (e: KeyboardEvent) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()
</script>

<tr
  class={['group text-[13px]', task && 'cursor-pointer hover:bg-base-200', task && app.selectedTaskId === task.id && 'bg-base-200']}
  data-testid="invoice-item"
  onclick={task ? () => app.select(task) : undefined}
>
  <td class="w-full max-w-0">
    <div class="flex items-center gap-0.5">
      {#if item.taskId}
        <button
          class="inline-flex shrink-0 opacity-50 hover:opacity-100 cursor-pointer disabled:opacity-30 disabled:cursor-default"
          title={task ? `Open task: ${task.title}` : 'Imported from a deleted task'}
          disabled={!task}
          data-testid="item-task"
          onclick={(e) => {
            e.stopPropagation()
            if (task) app.select(task)
          }}
        >
          <i class={['ph text-base', task?.kind === 'meeting' ? 'ph-users' : 'ph-check-square']}></i>
        </button>
      {/if}
      {#if item.taskId}
        <span class="px-1.5 py-0.5 border border-transparent w-full min-w-0 truncate" title={`${item.description}\n${locked}`} data-testid="item-description">{item.description}</span>
      {:else}
        <input
          class="{field} w-full min-w-0"
          placeholder="Description"
          bind:value={description}
          data-testid="item-description"
          onchange={saveDescription}
          onkeydown={blurOnEnter}
        />
      {/if}
    </div>
    {#if otherInvoices.length}
      <div class="flex flex-wrap items-center gap-x-1 pl-6 text-xs text-warning/80" data-testid="item-other-invoices">
        <i class="ph ph-warning"></i>Also on
        {#each otherInvoices as invoice, i (invoice.id)}
          <span
            ><button class="hover:underline" data-testid="item-other-invoice" onclick={(e) => {
              e.stopPropagation()
              app.show({ kind: 'invoice', invoiceId: invoice.id })
            }}
              >{invoice.number}</button
            >{i < otherInvoices.length - 1 ? ',' : ''}</span
          >
        {/each}
      </div>
    {/if}
  </td>
  <td>
    {#if item.taskId}
      <span class="block px-1.5 py-0.5 border border-transparent w-20 text-right tabular-nums" title={locked} data-testid="item-quantity">{formatQuantity(item.quantity)}</span>
    {:else}
      <input
        class="{field} w-20 text-right tabular-nums"
        inputmode="decimal"
        bind:value={quantity}
        data-testid="item-quantity"
        onchange={saveQuantity}
        onkeydown={blurOnEnter}
      />
    {/if}
  </td>
  <td>
    {#if item.taskId}
      <span class="flex items-center gap-0.5 px-1.5 py-0.5 border border-transparent w-28 tabular-nums" title={locked}>
        <span class="opacity-50">$</span><span class="text-right w-full" data-testid="item-rate">{formatPlainMoney(item.unitPriceMicros)}</span>
      </span>
    {:else}
      <label class={[field, 'flex items-center gap-0.5 w-28 tabular-nums focus-within:border-base-content/30 focus-within:bg-base-100']}>
        <span class="opacity-50">$</span>
        <input class="text-right w-full min-w-0 bg-transparent outline-none" inputmode="decimal" bind:value={rate} data-testid="item-rate" onchange={saveRate} onkeydown={blurOnEnter} />
      </label>
    {/if}
  </td>
  <td class="text-right tabular-nums whitespace-nowrap" data-testid="item-amount">{amount === null ? '—' : formatMoney(amount)}</td>
  <td class="w-0">
    <button
      class="btn btn-ghost btn-xs btn-square opacity-0 group-hover:opacity-70 text-error"
      title="Remove line"
      data-testid="item-delete"
      onclick={(e) => {
        e.stopPropagation()
        app.deleteInvoiceItem(item.id)
      }}
    >
      <i class="ph ph-trash text-base"></i>
    </button>
  </td>
</tr>
