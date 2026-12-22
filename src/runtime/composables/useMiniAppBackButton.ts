import { getCurrentInstance, onActivated, onBeforeUnmount, onDeactivated, onMounted, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { backButton } from '../client/backButton'

export interface MiniAppBackButtonOptions {
  /** Show the button only while true; a modal passes its `open` state. Default: always. */
  enabled?: MaybeRefOrGetter<boolean>
}

/**
 * Shows the messenger's back button while the component is on screen, with
 * `handler` on press. Layers stack: a modal inside a page takes the button and
 * gives it back on close. A page kept alive by `<KeepAlive>` lets go of it
 * while hidden. On the website it does nothing — draw your own.
 */
export function useMiniAppBackButton(handler: () => void, options: MiniAppBackButtonOptions = {}): void {
  const owner = getCurrentInstance()
  let release: (() => void) | undefined
  let visible = false
  const enabled = () => toValue(options.enabled ?? true)

  function sync() {
    if (visible && enabled() && !release) {
      release = backButton.push(() => handler(), owner)
    }
    else if ((!visible || !enabled()) && release) {
      release()
      release = undefined
    }
  }

  const show = (value: boolean) => {
    visible = value
    sync()
  }

  watch(enabled, sync)
  onMounted(() => show(true))
  onActivated(() => show(true))
  onDeactivated(() => show(false))
  onBeforeUnmount(() => show(false))
}
