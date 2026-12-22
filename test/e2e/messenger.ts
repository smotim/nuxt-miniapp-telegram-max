import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Frame, Route } from 'playwright-core'
import { onTestFinished } from 'vitest'
import { createPage, url } from '@nuxt/test-utils/e2e'
import type { NuxtPage } from '@nuxt/test-utils/e2e'
import type { useMiniApp } from '../../src/runtime/composables/useMiniApp'
import { signInitData, userFields } from '../signInitData'
import { SCRIPTS, scriptPath } from './scripts'

export const TELEGRAM_TOKEN = '1:telegram-test-token'
export const MAX_TOKEN = '2:max-test-token'

declare global {
  interface Window {
    /** <html> as a script of the app itself finds it in <head>. */
    __atStart: [className: string, colorScheme: string | undefined]
    /** What the page told the messenger: `[event, data]`. */
    __sent: Array<[event: string, data: Record<string, unknown>]>
    /** The module as the app's own code sees it: `plugins/expose.client.ts` of the fixture. */
    __miniApp: ReturnType<typeof useMiniApp>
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
    await routeScript(page, client, route => route.fulfill({ path: scriptPath(client), contentType: 'application/javascript' }))
  }
  return page
}

/** With any query: a new attempt to load the script has one. */
function routeScript(page: NuxtPage, client: keyof typeof SCRIPTS, handler: (route: Route) => Promise<void>): Promise<unknown> {
  return page.route(`${SCRIPTS[client]}*`, handler)
}

/** Holds the messenger's script on its way until the returned function lets it through. */
export async function holdScript(page: NuxtPage, client: keyof typeof SCRIPTS): Promise<() => void> {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await routeScript(page, client, async (route) => {
    await released
    await route.fallback()
  })
  return release
}

/** Cuts the page off from the messenger's script until the returned function restores the network. */
export async function blockScript(page: NuxtPage, client: keyof typeof SCRIPTS): Promise<() => void> {
  let blocked = true
  await routeScript(page, client, route => (blocked ? route.abort() : route.fallback()))
  return () => {
    blocked = false
  }
}

/** The web version of a messenger: the mini app in a frame of another site. */
export async function frameOfMessenger(launch: string): Promise<{ frame: Frame, received: () => Promise<string[]> }> {
  const messenger = createServer((_, response) => {
    response.setHeader('Content-Type', 'text/html')
    response.end(`<script>received = []; addEventListener('message', event => received.push(JSON.parse(event.data).eventType))</script>
      <iframe src="${launch.replaceAll('&', '&amp;')}" width="400" height="600"></iframe>`)
  })
  await new Promise<void>(resolve => messenger.listen(0, '127.0.0.1', resolve))
  onTestFinished(() => void messenger.close())

  const page = await createBrowserPage()
  await page.goto(`http://127.0.0.1:${(messenger.address() as AddressInfo).port}`, { waitUntil: 'networkidle' })
  return {
    frame: page.frames()[1]!,
    received: () => page.evaluate(() => (window as unknown as { received: string[] }).received),
  }
}

/** The addresses of the messengers' scripts the page asks for, from now on. */
export function requestsForScripts(page: NuxtPage): string[] {
  const requests: string[] = []
  page.on('request', (request) => {
    if (Object.values(SCRIPTS).some(script => request.url().startsWith(script))) requests.push(request.url())
  })
  return requests
}

export async function text(page: Pick<NuxtPage, 'locator'>, test: string): Promise<string | undefined> {
  return (await page.locator(`[data-test="${test}"]`).textContent())?.trim()
}

export async function waitForText(page: NuxtPage, test: string, expected: string): Promise<void> {
  await page.waitForFunction(([test, expected]) => (
    document.querySelector(`[data-test="${test}"]`)?.textContent?.trim() === expected
  ), [test, expected] as const)
}

export function atStart(page: NuxtPage): Promise<Window['__atStart']> {
  return page.evaluate(() => window.__atStart)
}

export function colorScheme(page: NuxtPage): Promise<string | undefined> {
  return page.evaluate(() => document.documentElement.dataset.colorScheme)
}

/** Switches the whole system, and waits for the page to hear of it: the event comes a frame after `matches` changes. */
export async function setSystemColorScheme(page: NuxtPage, colorScheme: 'light' | 'dark'): Promise<void> {
  const change = await page.evaluateHandle(scheme => ({
    heard: new Promise<void>((resolve) => {
      matchMedia(`(prefers-color-scheme: ${scheme})`).addEventListener('change', () => resolve(), { once: true })
    }),
  }), colorScheme)
  await page.emulateMedia({ colorScheme })
  await change.evaluate(({ heard }) => heard)
}

/** The version Telegram's script took from the launch; '6.0' when it saw none. */
export function telegramVersion(page: NuxtPage): Promise<string> {
  return page.evaluate(() => (window as unknown as { Telegram: { WebApp: { version: string } } }).Telegram.WebApp.version)
}

/** The start parameter for any page of the fixture: `shared/startRoute.ts` there reads it. */
export function startParamTo(route: string): string {
  return `to_${Buffer.from(route).toString('base64url')}`
}

export interface LaunchOptions {
  path?: string
  /** The fragment of the app's own link: a messenger puts its parameters after it. */
  fragment?: string
  user?: string
  /** Comes in init data and in the query of the address, in both messengers. */
  startParam?: string
  /** Of Telegram's API in the client. */
  version?: string
}

const TELEGRAM_THEME = JSON.stringify({ bg_color: '#17212b', text_color: '#f5f5f5' })

/** The address Telegram opens a mini app at. */
export function telegramLaunch({ path = '/', fragment, user = 'Ann', startParam, version = '9.1' }: LaunchOptions = {}): string {
  const extra: Record<string, string> = startParam ? { start_param: startParam } : {}
  const initData = signInitData(userFields({ id: 1, first_name: user }, extra), TELEGRAM_TOKEN)
  const params = `tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=${version}&tgWebAppPlatform=ios&tgWebAppThemeParams=${encodeURIComponent(TELEGRAM_THEME)}`
  return url(`${withQuery(path, 'tgWebAppStartParam', startParam)}#${fragment ? `${fragment}?` : ''}${params}`)
}

/** The address MAX opens a mini app at. */
export function maxLaunch({ path = '/', user = 'Max', startParam }: LaunchOptions = {}): string {
  const extra: Record<string, string> = startParam ? { start_param: startParam } : {}
  const initData = signInitData(userFields({ id: 2, first_name: user }, extra), MAX_TOKEN)
  return url(`${withQuery(path, 'WebAppStartParam', startParam)}#WebAppData=${encodeURIComponent(initData)}&WebAppPlatform=android&WebAppVersion=26.2.0`)
}

function withQuery(path: string, name: string, value?: string): string {
  return value ? `${path}${path.includes('?') ? '&' : '?'}${name}=${value}` : path
}

/** Data the page sent with this event, in order. */
export function sent(page: NuxtPage, event: string): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(event => window.__sent.filter(([name]) => name === event).map(([, data]) => data), event)
}

/** Waits for the page to send this event for the `count`-th time; the data it came with. */
export async function waitForSent(page: NuxtPage, event: string, count = 1): Promise<Record<string, unknown>> {
  await page.waitForFunction(([event, count]) => window.__sent.filter(([name]) => name === event).length >= count, [event, count] as const)
  return (await sent(page, event))[count - 1]!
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
