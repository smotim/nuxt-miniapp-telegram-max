interface BackButtonLike {
  show?(): void
  hide?(): void
  onClick?(callback: () => void): void
  offClick?(callback: () => void): void
}

/**
 * The messenger has one back button, and a page, a modal over it and a dialog
 * over the modal all want it. With a plain show/hide, closing the modal hid the
 * page's button while the page's handler stayed attached, and the next system
 * «back» closed the whole app. So the layers form a stack: the SDK sees the top
 * handler, a release brings back the one below, and the button hides only when
 * the stack is empty.
 *
 * The stack outlives the SDK it works for: layers pushed while the SDK is still
 * on its way get their button when it comes.
 */
export function createBackButtonStack() {
  const layers: Array<() => void> = []
  let button: BackButtonLike | undefined
  let attached: (() => void) | null = null

  function sync(): void {
    if (!button) return
    const top = layers.at(-1) ?? null
    if (top === attached) return

    try {
      if (attached) button.offClick?.(attached)
      attached = top
      if (top) {
        button.onClick?.(top)
        button.show?.()
      }
      else {
        button.hide?.()
      }
    }
    catch {
      // An old client without a working button: nothing to show.
    }
  }

  return {
    /** Adds a layer on top; returns its release. */
    push(handler: () => void): () => void {
      // Each layer gets its own function, so the same handler pushed twice is two layers.
      const layer = () => handler()
      layers.push(layer)
      sync()

      return () => {
        // Layers are not always released top-down: a page may unmount after its modal.
        const index = layers.indexOf(layer)
        if (index === -1) return
        layers.splice(index, 1)
        sync()
      }
    },

    /** The button to work with from now on; undefined when the client has none. */
    connect(next: BackButtonLike | undefined): void {
      button = next
      attached = null
      sync()
    },
  }
}

export const backButton = createBackButtonStack()
