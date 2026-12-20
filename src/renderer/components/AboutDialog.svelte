<script lang="ts">
  import logo from '../assets/logo.png'
  import { app } from '../state.svelte'

  let dialog: HTMLDialogElement
  let version = $state('')

  $effect(() => {
    if (!app.aboutOpen) return
    void window.opentasklog.titleBar('version').then((v) => (version = v))
    dialog.showModal()
  })

  function close() {
    app.aboutOpen = false
    dialog.close()
  }

  function onClose() {
    if (!dialog.open) app.aboutOpen = false
  }
</script>

<dialog class="modal" bind:this={dialog} onclose={onClose}>
  <div class="modal-box bg-base-200 max-w-xs flex flex-col items-center gap-2 text-center" data-testid="about-dialog">
    <img src={logo} alt="" class="size-16" />
    <h3 class="font-semibold text-base">OpenTasklog</h3>
    <p class="text-[13px] opacity-70" data-testid="about-version">Version {version}</p>
    <p class="text-[13px] opacity-80">A free and open-source to-do list, time tracker and invoicing app for consultants and freelancers.</p>
    <a class="text-xs opacity-70 hover:opacity-100" href="https://github.com/tanin47/opentasklog" target="_blank">github.com/tanin47/opentasklog</a>
    <div class="modal-action mt-2 self-stretch justify-center">
      <button class="btn btn-sm btn-ghost" data-testid="about-close" onclick={close}>Close</button>
    </div>
  </div>
  <form method="dialog" class="modal-backdrop"><button>close</button></form>
</dialog>
