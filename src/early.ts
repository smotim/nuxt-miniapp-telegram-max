/*
 * What the early script and the runtime have in common, repeated here because
 * the module may not import runtime code. A test keeps the two equal.
 */

/** Prefix of the keys in sessionStorage and localStorage. */
export const STORAGE_PREFIX = 'nuxt-miniapp:'
/** Prefix of the classes on <html>: `mini-app-telegram`, `mini-app-max`. */
export const CLASS_PREFIX = 'mini-app-'

export interface EarlyDetectOptions {
  storagePrefix: string
  classPrefix: string
  /** Attribute for the color scheme on <html>, or empty to leave it alone. */
  attribute: string
  /** Addresses of the messengers' scripts. */
  scripts: { telegram: string, max: string }
  /** In development launch parameters are enough, without a messenger around the page. */
  dev: boolean
}

/**
 * Runs as an inline script in <head>, before the page is drawn and before
 * hydration: marks <html> with the messenger, so markup rendered on the server
 * (always as the website) can differ by CSS without a flash, sets the color
 * scheme and starts fetching the messenger's script, which hydration waits for.
 * Telegram's theme is known only to that script, so here it is the one of the
 * last time. The script only looks: the launch itself is taken by the plugin,
 * by the same rules (`runtime/client/launch.ts`).
 *
 * Stringified into every page: it must not reference anything outside itself,
 * and comments stay out of its body, or they ship too.
 */
export function earlyDetect(options: EarlyDetectOptions): void {
  const root = document.documentElement
  const read = (storage: 'sessionStorage' | 'localStorage', key: string) => {
    try {
      return window[storage].getItem(options.storagePrefix + key) || ''
    }
    catch {
      return ''
    }
  }
  const launches = {
    telegram: /(?:^|[?&#])tgWebApp(?:Data|Platform)=/,
    max: /(?:^|[?&#])WebAppData=/,
  }
  const { TelegramWebviewProxy: proxy, webkit } = window as {
    TelegramWebviewProxy?: { resolveShare?: unknown }
    webkit?: { messageHandlers?: { contentInterface?: unknown } }
  }
  const isBrowserOfTelegram = proxy?.resolveShare || webkit?.messageHandlers?.contentInterface
  const bridges = {
    telegram: !isBrowserOfTelegram && ('TelegramWebviewProxy' in window || 'notify' in (window.external || {})),
    max: 'WebViewHandler' in window,
  }
  const clientOf = (hash: string) => (['telegram', 'max'] as const).find(client => launches[client].test(hash))

  const kept = (history.state || {})[`${options.storagePrefix}launch-hash`] || read('sessionStorage', 'launch-hash')
  const launched = clientOf(location.hash.slice(1)) || clientOf(kept)
  const client = launched && (options.dev || window.parent !== window || bridges[launched]) ? launched : 'web'

  if (options.attribute) {
    const last = client === 'telegram' && read('localStorage', 'color-scheme')
    const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    root.setAttribute(options.attribute, last === 'light' || last === 'dark' ? last : system)
  }
  if (client === 'web') return

  root.classList.add(options.classPrefix + client)
  document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'preload', as: 'script', href: options.scripts[client] }))
}
