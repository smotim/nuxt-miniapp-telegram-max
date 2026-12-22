import type { MiniAppSdk, WebMiniAppSdk } from '../../types'
import { createWebSdk } from './web'

/**
 * Stands in for the messenger's SDK until it comes, which may be never: the app
 * runs as the website, and what has a lasting effect is remembered for the SDK.
 */
export function createPendingSdk(): { sdk: WebMiniAppSdk, handOver: (next: MiniAppSdk) => void } {
  const asked = new Map<string, (next: MiniAppSdk) => void>()

  return {
    sdk: Object.assign(createWebSdk(), {
      ready: () => void asked.set('ready', next => next.ready()),
      expand: () => void asked.set('expand', next => next.expand()),
      setVerticalSwipes: (enabled: boolean) => void asked.set('swipes', next => next.setVerticalSwipes(enabled)),
      setClosingConfirmation: (enabled: boolean) => void asked.set('closing', next => next.setClosingConfirmation(enabled)),
    }),
    handOver: (next) => {
      asked.forEach(ask => ask(next))
      asked.clear()
    },
  }
}
