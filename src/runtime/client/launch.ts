import { isCompleteInitData } from '../shared/initData'
import type { MaxWebApp, MessengerClient, TelegramWebApp } from '../types'
import { sessionGet, sessionSet, STORAGE_PREFIX } from './storage'

/**
 * How a mini app was opened. The messenger adds launch parameters to the URL
 * hash: Telegram `#tgWebAppData=…`, MAX `#WebAppData=…`, after the app's own
 * fragment where the link has one: `#/events?tgWebAppData=…`, and in MAX, if
 * another app is right about it (`maxLaunch.ts` of github.com/XANXED/MaxTown),
 * `#/events#WebAppData=…`.
 */
export interface Launch {
  client: MessengerClient
  /** The launch parameters as received, without the app's own fragment. The messenger's script reads them from the address. */
  hash: string
  /** Raw init data; empty when the messenger sent none. */
  initData: string
}

/** Classes on <html>: `mini-app-telegram`, `mini-app-max`. */
export const CLASS_PREFIX = 'mini-app-'

const KEPT_LAUNCH = 'launch-hash'

/*
 * What makes a hash a launch. Telegram's names are its own, and some of its
 * launches come without data. MAX's are generic, so it takes the data itself:
 * a stray `#WebAppPlatform=` on a website link is not a launch.
 */
const HASH_PARAMS: Record<MessengerClient, { launch: RegExp, first: RegExp, data: string, platform: string, startParam: string }> = {
  telegram: {
    launch: /(?:^|[?&#])tgWebApp(?:Data|Platform)=/,
    first: /(^|[?&#])tgWebApp[A-Z]\w*=/,
    data: 'tgWebAppData',
    platform: 'tgWebAppPlatform',
    startParam: 'tgWebAppStartParam',
  },
  max: {
    launch: /(?:^|[?&#])WebAppData=/,
    first: /(^|[?&#])WebApp[A-Z]\w*=/,
    data: 'WebAppData',
    platform: 'WebAppPlatform',
    startParam: 'WebAppStartParam',
  },
}

const CLIENTS = Object.keys(HASH_PARAMS) as MessengerClient[]

/** Splits a hash into the app's own fragment and the launch parameters; null when it has none. */
function splitHash(hash: string): { own: string, client: MessengerClient, params: string } | null {
  for (const client of CLIENTS) {
    const { launch, first } = HASH_PARAMS[client]
    const start = launch.test(hash) ? first.exec(hash) : null
    // The values are encoded: a `#` among the parameters only stands between them.
    if (start) return { client, own: hash.slice(0, start.index), params: hash.slice(start.index + start[1]!.length).replaceAll('#', '&') }
  }
  return null
}

function readLaunch(hash: string): Launch & { cutShort: boolean } | null {
  const parts = splitHash(hash)
  if (!parts) return null
  const data = new URLSearchParams(parts.params).get(HASH_PARAMS[parts.client].data)
  const complete = isCompleteInitData(data)
  return { client: parts.client, hash: parts.params, initData: complete ? data : '', cutShort: !!data && !complete }
}

function currentHash(): string {
  return window.location.hash.replace(/^#/, '')
}

/**
 * The launch this page belongs to: the one in the address, or the one the tab
 * had before a reload. Null on the website, which includes a website opened by
 * a link with somebody's launch parameters in it (`hasMessenger`).
 */
export function findLaunch(): Launch & { reloaded: boolean } | null {
  const current = readLaunch(currentHash())
  const kept = readLaunch(window.history.state?.[STORAGE_PREFIX + KEPT_LAUNCH] ?? sessionGet(KEPT_LAUNCH) ?? '')
  // Data cut short means the address was rewritten: a router decodes the hash
  // when it puts it back, and `tgWebAppData=query_id=…&user=…` falls apart.
  const launch = current?.cutShort && kept?.client === current.client ? kept : current ?? kept ?? launchOfSdk()
  if (!launch || !hasMessenger(launch.client)) return null

  // Init data is signed anew on every launch, so the same parameters are the same launch.
  return { client: launch.client, hash: launch.hash, initData: launch.initData, reloaded: launch.hash === kept?.hash }
}

/** The app put a messenger's script on the page itself, and the script remembers a launch that the address no longer has. */
function launchOfSdk(): Launch | null {
  const { Telegram, WebApp } = window as SdkWindow
  const initData: Record<MessengerClient, string | null | undefined> = { telegram: Telegram?.WebApp?.initData, max: WebApp?.initData }
  const client = CLIENTS.find(client => initData[client])
  return client ? readLaunch(`${HASH_PARAMS[client].data}=${encodeURIComponent(initData[client]!)}`) : null
}

/** The transports the messengers' own scripts look for, besides the frame around the page. */
const BRIDGES: Record<MessengerClient, () => boolean> = {
  telegram: () => !isBrowserOfTelegram() && ('TelegramWebviewProxy' in window || 'notify' in (window.external ?? {})),
  max: () => 'WebViewHandler' in window,
}

/**
 * Telegram opens links from chats in a browser of its own, and there every page
 * has the bridge of a mini app. What tells it from one is something no mini app
 * is given: `resolveShare` on Android, `contentInterface` on iOS.
 */
function isBrowserOfTelegram(): boolean {
  const { TelegramWebviewProxy, webkit } = window as TelegramBrowserWindow
  return !!TelegramWebviewProxy?.resolveShare || !!webkit?.messageHandlers?.contentInterface
}

interface TelegramBrowserWindow {
  TelegramWebviewProxy?: { resolveShare?: unknown }
  webkit?: { messageHandlers?: { contentInterface?: unknown } }
}

/**
 * Whether there is a messenger to talk to. Launch parameters alone do not prove
 * it: anyone can put valid ones, of their own account, into a link to the site,
 * and a visitor who follows it in a browser would be signed in as them. In a
 * frame the messenger is taken on trust — `frame-ancestors` decides who may
 * frame the site. In development too, for a launch to be tried in a browser.
 */
function hasMessenger(client: MessengerClient): boolean {
  return import.meta.dev || window.parent !== window || BRIDGES[client]()
}

/** Keeps the launch for reloads of this tab. False when the storage is blocked or full. */
export function keepLaunch(launch: Launch): boolean {
  return sessionSet(KEPT_LAUNCH, launch.hash)
}

/**
 * Keeps the launch in the current history entry, which survives a reload where
 * site data is blocked: a frame of a messenger's web version in a browser
 * without third-party cookies. To be called on every new entry.
 */
export function keepLaunchInHistory(launch: Launch): void {
  replaceEntry({ ...window.history.state, [STORAGE_PREFIX + KEPT_LAUNCH]: launch.hash })
}

export function launchParam(launch: Launch, param: 'platform' | 'startParam'): string | null {
  return new URLSearchParams(launch.hash).get(HASH_PARAMS[launch.client][param]) || null
}

/** Takes the launch parameters out of the address and leaves the app's own fragment. */
export function stripLaunchHash(): void {
  const parts = splitHash(currentHash())
  if (parts) replaceHash(parts.own)
}

/**
 * Runs with the launch parameters in the address, where the messenger's script
 * looks for them, and puts the address back.
 */
export async function withLaunchHash<T>(launch: Launch, run: () => Promise<T>): Promise<T> {
  const before = currentHash()
  if (before === launch.hash) return run()

  replaceHash(launch.hash)
  try {
    return await run()
  }
  finally {
    if (currentHash() === launch.hash) replaceHash(before)
  }
}

function replaceHash(hash: string): void {
  const { pathname, search } = window.location
  replaceEntry(window.history.state, pathname + search + (hash && `#${hash}`))
}

function replaceEntry(state: unknown, address?: string): void {
  try {
    window.history.replaceState(state, '', address)
  }
  catch {
    // WebKit refuses once a page has done it 100 times in 10 seconds. The entry then stays as it is.
  }
}

/**
 * Starts the page over when it is given another launch while it runs: if
 * nothing else in the address differs, the browser only changes the hash.
 * Telegram does that with a bot that answers a request to join a chat with one
 * more mini app, and so does a launch pasted into the address bar.
 */
export function restartOnNewLaunch(launch: Launch | null): void {
  window.addEventListener('hashchange', () => {
    const next = readLaunch(currentHash())
    if (next && next.hash !== launch?.hash && hasMessenger(next.client)) window.location.reload()
  })
}

/** What the messengers' scripts put on the page. */
export interface SdkWindow {
  Telegram?: {
    WebApp?: TelegramWebApp
    /** The way Telegram's app talks to its script. */
    WebView?: { receiveEvent?(event: string, data: Record<string, unknown>): void }
  }
  WebApp?: MaxWebApp
}
