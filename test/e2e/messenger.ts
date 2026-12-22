import { createPage, url } from '@nuxt/test-utils/e2e'
import type { NuxtPage } from '@nuxt/test-utils/e2e'
import { signInitData, userFields } from '../signInitData'
import { SCRIPTS, scriptPath } from './scripts'

export const TELEGRAM_TOKEN = '1:telegram-test-token'
export const MAX_TOKEN = '2:max-test-token'

declare global {
  interface Window {
    /** What the page told the messenger: `[event, data]`. */
    __sent: Array<[event: string, data: Record<string, unknown>]>
  }
}

/** The bridge a messenger's app puts into its webview before the page starts. Runs in the page. */
const BRIDGES = {
  telegram: () => {
    const sent: Window['__sent'] = window.__sent = []
    Object.assign(window, { TelegramWebviewProxy: {
      postEvent: (event: string, data: string) => sent.push([event, JSON.parse(data) || {}]),
    } })
  },
  max: () => {
    const sent: Window['__sent'] = window.__sent = []
    Object.assign(window, { WebViewHandler: {
      postEvent: (event: string, data: string) => sent.push([event, JSON.parse(data) || {}]),
    } })
  },
}

/** A page of the messenger's webview: its bridge is there, its script comes from the copy of this run. */
export async function createWebview(client: keyof typeof BRIDGES): Promise<NuxtPage> {
  const page = await createBrowserPage()
  await page.addInitScript(BRIDGES[client])
  return page
}

/** An ordinary browser: the scripts load just as well, there is no messenger to talk to. */
export async function createBrowserPage(): Promise<NuxtPage> {
  const page = await createPage()
  for (const client of ['telegram', 'max'] as const) {
    await page.route(SCRIPTS[client], route => route.fulfill({ path: scriptPath(client), contentType: 'application/javascript' }))
  }
  return page
}

export interface LaunchOptions {
  path?: string
  user?: string
  startParam?: string
}

const TELEGRAM_THEME = JSON.stringify({ bg_color: '#17212b', text_color: '#f5f5f5' })

/** The address Telegram opens a mini app at. */
export function telegramLaunch({ path = '/', user = 'Ann', startParam }: LaunchOptions = {}): string {
  const extra: Record<string, string> = startParam ? { start_param: startParam } : {}
  const initData = signInitData(userFields({ id: 1, first_name: user }, extra), TELEGRAM_TOKEN)
  const params = `tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=9.1&tgWebAppPlatform=ios&tgWebAppThemeParams=${encodeURIComponent(TELEGRAM_THEME)}`
  return url(`${path}#${params}`)
}

/** The address MAX opens a mini app at. */
export function maxLaunch({ path = '/', user = 'Max', startParam }: LaunchOptions = {}): string {
  const extra: Record<string, string> = startParam ? { start_param: startParam } : {}
  const initData = signInitData(userFields({ id: 2, first_name: user }, extra), MAX_TOKEN)
  return url(`${path}#WebAppData=${encodeURIComponent(initData)}&WebAppPlatform=android&WebAppVersion=26.2.0`)
}

/** Data the page sent with this event, in order. */
export function sent(page: NuxtPage, event: string): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(event => window.__sent.filter(([name]) => name === event).map(([, data]) => data), event)
}

/** Telegram's app answers the page. */
export function fromTelegram(page: NuxtPage, event: string, data: Record<string, unknown> = {}): Promise<void> {
  return page.evaluate(([event, data]) => {
    const { Telegram } = window as unknown as { Telegram: { WebView: { receiveEvent(event: string, data: unknown): void } } }
    Telegram.WebView.receiveEvent(event, data)
  }, [event, data] as const)
}

/** MAX's app answers the page. */
export function fromMax(page: NuxtPage, event: string, data: Record<string, unknown> = {}): Promise<void> {
  return page.evaluate(([event, data]) => {
    const { WebApp } = window as unknown as { WebApp: { sendEvent(event: string, data: string): Promise<void> } }
    return WebApp.sendEvent(event, JSON.stringify(data))
  }, [event, data] as const)
}
