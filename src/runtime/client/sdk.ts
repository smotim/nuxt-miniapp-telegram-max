import type { MaxWebApp, MessengerClient, TelegramWebApp } from '../types'
import { withLaunchHash } from './launch'
import type { Launch, SdkWindow } from './launch'

export type RawSdk = TelegramWebApp | MaxWebApp

/** The wait before a script that did not load is asked for again; doubles every time. */
const RETRY_DELAY_MS = 5_000

/** The scripts by their own names: an app may take one from anywhere, and Telegram's guide adds a version (`?65`). */
const SCRIPT_NAMES: Record<MessengerClient, RegExp> = {
  telegram: /\/telegram-web-app\.js(?:\?|$)/,
  max: /\/max-web-app\.js(?:\?|$)/,
}

function sdkOf(client: MessengerClient): RawSdk | undefined {
  const { Telegram, WebApp } = window as SdkWindow
  const sdks: Record<MessengerClient, RawSdk | undefined> = { telegram: Telegram?.WebApp, max: WebApp }
  return sdks[client]
}

/**
 * Hands the messenger's SDK to `attach` whenever it comes. Resolves with the
 * first attempt to load the script, so that nobody waits for the next ones.
 */
export async function connectSdk(launch: Launch, src: string, attach: (sdk: RawSdk) => void): Promise<void> {
  if (!sdkOf(launch.client)) await tagOfApp(launch.client)
  await tryToConnect(launch, src, attach, 0)
}

async function tryToConnect(launch: Launch, src: string, attach: (sdk: RawSdk) => void, failures: number): Promise<void> {
  const ran = !!sdkOf(launch.client) || await runScript(launch, addressOfAttempt(src, failures))
  if (sdkOf(launch.client)) attachLatest(launch.client, attach)
  // A script that ran and left nothing would do the same again: MAX's throws where site data is blocked.
  else if (!ran) void nextChance(RETRY_DELAY_MS * 2 ** failures).then(() => tryToConnect(launch, src, attach, failures + 1))
}

/**
 * Attaches the SDK on the page, and the next one that takes its place: the app
 * may run the script once more, from a tag of its own that came later. The
 * messenger's app then talks to the last copy only. Its web version talks to
 * all of them, so in a frame the first one stays.
 */
function attachLatest(client: MessengerClient, attach: (sdk: RawSdk) => void): void {
  let attached: RawSdk | undefined
  const update = () => {
    const sdk = sdkOf(client)
    if (!sdk || sdk === attached) return
    attached = sdk
    attach(sdk)
  }
  update()
  // `load` of a script does not bubble.
  if (window.parent === window) document.addEventListener('load', update, true)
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
  return !!sdkOf(launch.client) || withLaunchHash(launch, () => load(Object.assign(document.createElement('script'), { src })))
}

/** Puts the element on the page; whether its file loaded. */
async function load(element: HTMLLinkElement | HTMLScriptElement): Promise<boolean> {
  const loaded = settled(element)
  document.head.appendChild(element)
  if (!await loaded) element.remove()
  return loaded
}

function settled(element: HTMLElement): Promise<boolean> {
  return new Promise((resolve) => {
    element.addEventListener('load', () => resolve(true), { once: true })
    element.addEventListener('error', () => resolve(false), { once: true })
  })
}

/**
 * Waits for a tag of the app itself, so that the script does not run twice.
 * Only an `async` one can still be on its way: Nuxt puts the others before its
 * own script. And it may have failed before anyone listened.
 */
async function tagOfApp(client: MessengerClient): Promise<void> {
  const tag = Array.from(document.scripts).find(({ src, async }) => async && SCRIPT_NAMES[client].test(src))
  if (tag) await Promise.race([settled(tag), nextChance(RETRY_DELAY_MS)])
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
