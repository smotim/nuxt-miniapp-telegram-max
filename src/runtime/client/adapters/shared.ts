import type { ColorScheme } from '../../types'

/**
 * Calls the SDK and swallows what it throws or rejects. Old clients expose
 * methods they cannot run, and MAX rejects the promise of what a client lacks:
 * nobody waits for these calls, so it would be an unhandled rejection.
 */
export function callSdkSafely(action: () => unknown): void {
  try {
    const result = action()
    if (result instanceof Promise) result.catch(() => {})
  }
  catch {
    // The client exposes the method but cannot run it.
  }
}

const WEB_PROTOCOLS = ['http:', 'https:']
const SYSTEM_PROTOCOLS = ['mailto:', 'tel:']

/**
 * The link as an absolute one: a messenger does not know the address of the
 * page. Null for what must not be opened — a `javascript:` URL would run in the
 * page, the way the messengers' own `openLink` never lets it.
 */
export function parseLink(url: string): URL | null {
  try {
    const link = new URL(url, document.baseURI)
    return [...WEB_PROTOCOLS, ...SYSTEM_PROTOCOLS].includes(link.protocol) ? link : null
  }
  catch {
    return null
  }
}

/** Whether it is an https link to one of `hosts`. */
export function isLinkOf(link: URL, hosts: readonly string[]): boolean {
  return link.protocol === 'https:' && hosts.includes(link.hostname)
}

/**
 * Opens a link from a mini app. The messenger takes web links only; mail and
 * phone ones reach the system through a new window: Telegram for Android does
 * not let the page itself go to `mailto:`.
 */
export function openFromMiniApp(url: string, openWebLink: (link: URL) => unknown): void {
  const link = parseLink(url)
  if (!link) return
  if (WEB_PROTOCOLS.includes(link.protocol)) callSdkSafely(() => openWebLink(link))
  else window.open(link.href, '_blank')
}

/** Opens a new tab, falling back to this one when a popup blocker refuses. Mail and phone links leave the page where it is. */
export function openFromWebsite(url: string): void {
  const link = parseLink(url)
  if (!link) return

  // Without 'noopener' in the features: with it window.open always returns
  // null and the fallback would leave the page even when the tab opened.
  const opened = WEB_PROTOCOLS.includes(link.protocol) ? window.open(link.href, '_blank') : null
  if (opened) opened.opener = null
  else window.location.href = link.href
}

const DARK_QUERY = '(prefers-color-scheme: dark)'

/** The color scheme of the system: for the website, and for MAX, whose SDK has no theme. */
export function mediaColorScheme(): ColorScheme {
  return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}

export function onMediaColorSchemeChange(callback: (scheme: ColorScheme) => void): () => void {
  const query = window.matchMedia?.(DARK_QUERY)
  if (!query) return () => {}
  const listener = () => callback(mediaColorScheme())
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
