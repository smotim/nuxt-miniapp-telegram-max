import type { ComponentInternalInstance } from 'vue'
import type { TelegramWebApp } from '../types'
import { callSdkSafely } from './adapters/shared'

interface Layer {
  handler: () => void
  /** The component it belongs to; null for one pushed through the SDK. */
  owner: ComponentInternalInstance | null
}

/** Lets the next page come with a layer of its own: the page transition of Nuxt's guide takes 400 ms. */
const HIDE_DELAY_MS = 500

/**
 * The messenger has one back button, and a page, a modal over it and a dialog
 * over the modal all want it. With a plain show/hide, closing the modal hid the
 * page's button while the page's handler stayed attached, and the next system
 * «back» closed the whole app. So the layers form a stack: a press goes to the
 * top one, and the button hides only when the stack is empty.
 *
 * The stack outlives the SDK it works for: layers pushed while the SDK is still
 * on its way get their button when it comes.
 */
export function createBackButtonStack() {
  const layers: Layer[] = []
  let button: TelegramWebApp['BackButton']
  let visible: boolean | undefined
  let hiding: ReturnType<typeof setTimeout> | undefined

  // One handler for all layers. With its own for each, a layer that goes away
  // on a press would bring in the next one, and the script may call that too.
  const press = () => layers.at(-1)?.handler()

  function setVisible(value: boolean): void {
    if (value === visible) return
    visible = value
    callSdkSafely(() => (value ? button?.show?.() : button?.hide?.()))
  }

  return {
    /**
     * Adds a layer on top; returns its release. The layer of a component goes
     * under those of the components inside it, which may be there before it:
     * they mount first.
     */
    push(handler: () => void, owner: ComponentInternalInstance | null = null): () => void {
      const layer: Layer = { handler, owner }
      const above = layers.findIndex(other => isInside(other.owner, owner))
      layers.splice(above === -1 ? layers.length : above, 0, layer)
      clearTimeout(hiding)
      setVisible(true)

      return () => {
        // Layers are not always released top-down: a page may unmount after its modal.
        const index = layers.indexOf(layer)
        if (index === -1) return
        layers.splice(index, 1)
        if (!layers.length) hiding = setTimeout(setVisible, HIDE_DELAY_MS, false)
      }
    },

    /** The button to work with from now on; undefined when the client has none. */
    connect(next: TelegramWebApp['BackButton']): void {
      clearTimeout(hiding)
      button = next
      callSdkSafely(() => button?.onClick?.(press))
      // Hidden, too: Telegram for Android still shows it if the page before this one did.
      visible = undefined
      setVisible(layers.length > 0)
    },
  }
}

function isInside(component: ComponentInternalInstance | null, ancestor: ComponentInternalInstance | null): boolean {
  if (!component || !ancestor) return false
  return component.parent === ancestor || isInside(component.parent, ancestor)
}

export const backButton = createBackButtonStack()
