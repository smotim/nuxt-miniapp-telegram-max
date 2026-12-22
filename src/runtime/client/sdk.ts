import type { MaxWebApp, MessengerClient, TelegramWebApp } from '../types'
import { withLaunchHash } from './launch'
import type { Launch, SdkWindow } from './launch'

type RawSdk = TelegramWebApp | MaxWebApp

/** The wait before a script that did not load is asked for again. It doubles every time, up to five minutes. */
const RETRY_DELAY_MS = 5_000
const LONGEST_RETRY_DELAY_MS = 300_000

/** How long a tag of the app itself is waited for. It may have failed before anyone listened, and WebKit does not list a file that got no answer. */
const TAG_TIMEOUT_MS = 5_000

/** The scripts by their own names: an app may take one from anywhere, and Telegram's guide adds a version (`?65`). */
const SCRIPT_NAMES: Record<MessengerClient, RegExp> = {
  telegram: /\/telegram-web-app\.js(?:\?|$)/,
  max: /\/max-web-app\.js(?:\?|$)/,
}

/** The launch parameter with the platform. It is there without init data too, as in an app opened from a keyboard button in Telegram. */
const PLATFORM_PARAMS: Record<MessengerClient, string> = { telegram: 'tgWebAppPlatform', max: 'WebAppPlatform' }

/**
 * The SDK on the page. Not one from a script of the app that ran without the
 * launch in the address: that knows neither the user nor the client's version.
 */
function sdkOf({ client, hash, initData }: Launch): RawSdk | undefined {
  const { Telegram, WebApp } = window as SdkWindow
  const sdks: Record<MessengerClient, RawSdk | undefined> = { telegram: Telegram?.WebApp, max: WebApp }
  const sdk = sdks[client]
  const platform = new URLSearchParams(hash).get(PLATFORM_PARAMS[client])
  const knowsLaunch = initData ? sdk?.initData : !platform || sdk?.platform === platform
  return knowsLaunch ? sdk : undefined
}

/**
 * Hands the messenger's SDK to `attach` whenever it comes. Resolves with the
 * first attempt to load the script, so that nobody waits for the next ones.
 */
export async function connectSdk(launch: Launch, src: string, attach: (sdk: RawSdk) => void): Promise<void> {
  attachLatest(launch, attach)
  if (!sdkOf(launch)) await tagOfApp(launch.client)
  await loadSdk(launch, src, 0)
}

/**
 * Waits for a tag of the app itself, so that the script does not run twice, and
 * runs while the launch is still in the address. Only an `async` one can be on
 * its way by now: Nuxt puts the others before its own script. And the browser
 * lists the files it is done with, whether they came or not.
 */
async function tagOfApp(client: MessengerClient): Promise<void> {
  const tag = Array.from(document.scripts).find(({ src, async }) => (
    async && SCRIPT_NAMES[client].test(src) && !performance.getEntriesByName(src).length
  ))
  if (tag) await Promise.race([settled(tag), new Promise(resolve => setTimeout(resolve, TAG_TIMEOUT_MS))])
}

/**
 * Attaches the SDK as it comes, and the next one that takes its place: the app
 * may have a tag of its own for the script. The messenger's app then talks to
 * the last copy only. Its web version talks to all of them, so in a frame the
 * first one stays.
 */
function attachLatest(launch: Launch, attach: (sdk: RawSdk) => void): void {
  let attached: RawSdk | undefined
  const update = () => {
    const sdk = sdkOf(launch)
    if (!sdk || sdk === attached || (attached && window.parent !== window)) return
    attached = sdk
    attach(sdk)
  }
  update()
  // `load` of a script does not bubble.
  document.addEventListener('load', update, true)
}

/**
 * Loads the script unless the SDK is there, and tries again if the file did not
 * come. If it did, another attempt would end the same: MAX's script throws where
 * site data is blocked, and under `require-trusted-types-for 'script'` the
 * browser throws at a script added by its address.
 */
async function loadSdk(launch: Launch, src: string, failures: number): Promise<void> {
  const isOver = !!sdkOf(launch) || await runScript(launch, addressOfAttempt(src, failures)).catch(() => true)
  if (!isOver) void nextChance(delayAfter(failures)).then(() => loadSdk(launch, src, failures + 1))
}

function delayAfter(failures: number): number {
  return Math.min(RETRY_DELAY_MS * 2 ** failures, LONGEST_RETRY_DELAY_MS)
}

/** Chromium never asks the network again for a file that failed to preload on this page, so a new attempt needs a new address. */
function addressOfAttempt(src: string, failures: number): string {
  if (!failures) return src
  const address = new URL(src, document.baseURI)
  address.searchParams.set('retry', String(failures))
  return address.href
}

/**
 * The script looks for the launch in the address as it runs, and by then the
 * app may be up and on another page. So the file is fetched ahead, and the
 * address changes only for the moment the script runs.
 */
async function runScript(launch: Launch, src: string): Promise<boolean> {
  const file = Object.assign(document.createElement('link'), { rel: 'preload', as: 'script', href: src })
  if (!await load(file)) return false
  return !!sdkOf(launch) || withLaunchHash(launch, () => load(Object.assign(document.createElement('script'), { src })))
}

/** Puts the element on the page; whether its file loaded. */
function load(element: HTMLLinkElement | HTMLScriptElement): Promise<boolean> {
  const loaded = settled(element)
  document.head.appendChild(element)
  return loaded
}

function settled(element: HTMLElement): Promise<boolean> {
  return new Promise((resolve) => {
    element.addEventListener('load', () => resolve(true))
    element.addEventListener('error', () => resolve(false))
  })
}

/** The network is back, the user is back, or `delay` has passed. */
function nextChance(delay: number): Promise<void> {
  return new Promise((resolve) => {
    const listeners = new AbortController()
    const finish = () => {
      clearTimeout(timer)
      listeners.abort()
      resolve()
    }
    const timer = setTimeout(finish, delay)
    window.addEventListener('online', finish, listeners)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') finish()
    }, listeners)
  })
}
