<script lang="ts">
  import logo from '../assets/logo.png'
  import { app } from '../state.svelte'

  let button: HTMLButtonElement | undefined = $state()
  let menu = $state<{ x: number; y: number } | null>(null)

  function toggle() {
    if (menu || !button) {
      menu = null
      return
    }
    const rect = button.getBoundingClientRect()
    menu = { x: rect.left, y: rect.bottom + 4 }
  }

  function run(action: () => void) {
    menu = null
    action()
  }

  function closeOnOutsideClick(e: MouseEvent) {
    const target = e.target as HTMLElement
    if (menu && !target.closest('[data-testid="app-menu"]') && !target.closest('[data-testid="app-menu-button"]')) menu = null
  }
</script>

<svelte:window
  onclick={closeOnOutsideClick}
  oncontextmenu={closeOnOutsideClick}
  onkeydown={(e) => e.key === 'Escape' && (menu = null)}
  onblur={() => (menu = null)}
  onresize={() => (menu = null)}
/>

<button
  class="btn btn-ghost btn-sm btn-square"
  title="OpenTasklog"
  data-testid="app-menu-button"
  style="-webkit-app-region: no-drag"
  bind:this={button}
  onclick={toggle}
>
  <img src={logo} alt="OpenTasklog" class="size-5" />
</button>

{#if menu}
  <div
    class="fixed z-50 w-48 rounded-lg border border-base-content/10 bg-base-200 shadow-lg p-1 text-[13px]"
    style:left="{menu.x}px"
    style:top="{menu.y}px"
    style="-webkit-app-region: no-drag"
    data-testid="app-menu"
  >
    <button class="w-full flex items-center gap-2 text-left rounded-md px-2 py-1.5 hover:bg-base-300" data-testid="app-menu-about" onclick={() => run(() => (app.aboutOpen = true))}>
      <i class="ph ph-info text-sm opacity-70"></i>About OpenTasklog
    </button>
    <button
      class="w-full flex items-center gap-2 text-left rounded-md px-2 py-1.5 hover:bg-base-300"
      data-testid="app-menu-check-updates"
      onclick={() => run(() => void window.opentasklog.titleBar('check-for-updates'))}
    >
      <i class="ph ph-arrows-clockwise text-sm opacity-70"></i>Check for updates
    </button>
  </div>
{/if}
