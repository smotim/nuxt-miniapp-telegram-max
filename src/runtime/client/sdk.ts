import type { MaxWebApp, MessengerClient, TelegramWebApp } from '../types'
import { withLaunchHash } from './launch'
import type { Launch, SdkWindow } from './launch'

export type RawSdk = TelegramWebApp | MaxWebApp

/** The wait before a script that did not load is asked for again; doubles every time. */
const RETRY_DELAY_MS = 5_000

/** How long a native dialog may stay unanswered before it counts as the fallback status. */
export const NATIVE_RESPONSE_TIMEOUT_MS = 30_000

/**
 * Calls the SDK and swallows what it throws or rejects. Old clients expose
 * methods they cannot run, and MAX in a browser rejects the promise of every
 * haptic call — an unhandled rejection per tap otherwise.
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

/** A callback-style SDK call as a promise that settles with `timeoutStatus` if the client stays silent. */
export function waitForSdkStatus<TStatus extends string>(
  timeoutStatus: TStatus,
  request: (settle: (status: TStatus) => void) => void,
): Promise<TStatus> {
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => settle(timeoutStatus), NATIVE_RESPONSE_TIMEOUT_MS)
    function settle(status: TStatus) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(status)
    }

    try {
      request(settle)
    }
    catch (error) {
      clearTimeout(timer)
      reject(error)
    }
  })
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
  if (!sdkOf(launch.client)) await tagOfApp(src)
  await tryToConnect(launch, src, attach, 0)
}

async function tryToConnect(launch: Launch, src: string, attach: (sdk: RawSdk) => void, failures: number): Promise<void> {
  const ran = !!sdkOf(launch.client) || await runScript(launch, addressOfAttempt(src, failures))
  const sdk = sdkOf(launch.client)
  if (sdk) attach(sdk)
  // A script that ran and left nothing would do the same again: MAX's throws where site data is blocked.
  else if (!ran) void nextChance(RETRY_DELAY_MS * 2 ** failures).then(() => tryToConnect(launch, src, attach, failures + 1))
}

/** Chromium never asks the network again for a file that failed to preload on this page, so a new attempt needs a new address. */
function addressOfAttempt(src: string, failures: number): string {
  if (!failures) return src
  const address = new URL(src, document.baseURI)
  address.searchParams.set('retry', String(failures))
  return address.href
}

/**
 * The script reads the launch from the address as it runs, and by then the app
 * may be up and on another page. So the file is fetched ahead, and the address
 * changes only for the moment the script runs.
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
 * Waits for the same script in a tag of the app itself: it must not run twice.
 * Only an `async` one can still be on its way — the browser has dealt with the
 * others before the app starts — and it may have failed before anyone listened.
 */
async function tagOfApp(src: string): Promise<void> {
  const { href } = new URL(src, document.baseURI)
  const tag = Array.from(document.scripts).find(script => script.src === href && script.async)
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
