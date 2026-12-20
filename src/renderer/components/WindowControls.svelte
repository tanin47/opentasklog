<script lang="ts">
  let maximized = $state(false)

  void window.opentasklog.titleBar('is-maximized').then((value) => (maximized = value))
  window.opentasklog.onMaximized((value) => (maximized = value))
</script>

<div class="flex items-stretch shrink-0 self-stretch" style="-webkit-app-region: no-drag" data-testid="window-controls">
  <button class="w-11 flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-base-content/10" title="Minimize" data-testid="window-minimize" onclick={() => window.opentasklog.titleBar('minimize')}>
    <i class="ph ph-minus text-sm"></i>
  </button>
  <button
    class="w-11 flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-base-content/10"
    title={maximized ? 'Restore' : 'Maximize'}
    data-testid="window-maximize"
    data-maximized={maximized}
    onclick={() => window.opentasklog.titleBar('toggle-maximize')}
  >
    <i class={['ph text-sm', maximized ? 'ph-copy' : 'ph-square']}></i>
  </button>
  <button class="w-11 flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-red-600 hover:text-white" title="Close" data-testid="window-close" onclick={() => window.opentasklog.titleBar('close')}>
    <i class="ph ph-x text-sm"></i>
  </button>
</div>
