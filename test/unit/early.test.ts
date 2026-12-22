import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASS_PREFIX, earlyDetect, STORAGE_PREFIX } from '../../src/early'
import type { EarlyDetectOptions } from '../../src/early'
import { CLASS_PREFIX as RUNTIME_CLASS_PREFIX, findLaunch } from '../../src/runtime/client/launch'
import { STORAGE_PREFIX as RUNTIME_STORAGE_PREFIX } from '../../src/runtime/client/storage'

const root = document.documentElement

const OPTIONS: EarlyDetectOptions = {
  storagePrefix: STORAGE_PREFIX,
  classPrefix: CLASS_PREFIX,
  attribute: 'data-color-scheme',
  scripts: { telegram: 'https://telegram.test/sdk.js', max: 'https://max.test/sdk.js' },
  dev: false,
}

/** The same way the page runs it: from its source text. */
function runAsInlineScript(options: Partial<EarlyDetectOptions> = {}) {
  new Function(`(${earlyDetect.toString()})(${JSON.stringify({ ...OPTIONS, ...options })})`)()
}

function preferScheme(scheme: 'light' | 'dark') {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === `(prefers-color-scheme: ${scheme})` }))
}

const preloaded = () => Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel=preload]'), link => link.href)

const DATA = encodeURIComponent('auth_date=1&hash=abc')

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  root.className = ''
  root.removeAttribute('data-color-scheme')
  document.head.innerHTML = ''
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('earlyDetect', () => {
  it('shares its prefixes with the runtime', () => {
    expect(STORAGE_PREFIX).toBe(RUNTIME_STORAGE_PREFIX)
    expect(CLASS_PREFIX).toBe(RUNTIME_CLASS_PREFIX)
  })

  it('marks <html>, restores the scheme and starts fetching the script in a messenger', () => {
    vi.stubGlobal('TelegramWebviewProxy', {})
    localStorage.setItem(`${STORAGE_PREFIX}color-scheme`, 'dark')
    window.history.replaceState(null, '', `/#tgWebAppData=${DATA}`)
    runAsInlineScript()

    expect(root.className).toBe('mini-app-telegram')
    expect(root.getAttribute('data-color-scheme')).toBe('dark')
    expect(preloaded()).toEqual([OPTIONS.scripts.telegram])
  })

  it('gives the website the scheme of the system and nothing else', () => {
    localStorage.setItem(`${STORAGE_PREFIX}color-scheme`, 'dark')
    preferScheme('light')
    runAsInlineScript()

    expect(root.className).toBe('')
    expect(root.getAttribute('data-color-scheme')).toBe('light')
    expect(preloaded()).toEqual([])

    preferScheme('dark')
    runAsInlineScript()
    expect(root.getAttribute('data-color-scheme')).toBe('dark')
  })

  it('goes by the scheme of the system at the first launch in Telegram, and always in MAX', () => {
    preferScheme('dark')
    vi.stubGlobal('TelegramWebviewProxy', {})
    window.history.replaceState(null, '', `/#tgWebAppData=${DATA}`)
    runAsInlineScript()
    expect(root.getAttribute('data-color-scheme')).toBe('dark')

    localStorage.setItem(`${STORAGE_PREFIX}color-scheme`, 'light')
    vi.stubGlobal('WebViewHandler', {})
    window.history.replaceState(null, '', `/#WebAppData=${DATA}`)
    runAsInlineScript()
    expect(root.getAttribute('data-color-scheme')).toBe('dark')
  })

  it('does not touch the scheme without the option', () => {
    runAsInlineScript({ attribute: '' })
    expect(root.getAttributeNames()).not.toContain('data-color-scheme')
  })

  it('needs no messenger around the page in development', () => {
    window.history.replaceState(null, '', `/#WebAppData=${DATA}`)
    runAsInlineScript({ dev: true })
    expect(root.className).toBe('mini-app-max')
  })

  it('marks <html> when the storage is blocked', () => {
    vi.stubGlobal('TelegramWebviewProxy', {})
    for (const storage of ['sessionStorage', 'localStorage']) {
      vi.spyOn(window, storage as 'sessionStorage', 'get').mockImplementation(() => {
        throw new DOMException('Access is denied', 'SecurityError')
      })
    }
    window.history.replaceState(null, '', `/#tgWebAppData=${DATA}`)
    runAsInlineScript()

    expect(root.className).toBe('mini-app-telegram')
  })
})

/** The class of the early script and the client of the plugin must never differ. */
describe('earlyDetect and findLaunch agree', () => {
  const hashes = [
    '',
    'comments',
    'WebAppPlatform=1',
    `tgWebAppData=${DATA}`,
    'tgWebAppVersion=9.1&tgWebAppPlatform=ios',
    `/events?tgWebAppData=${DATA}`,
    `map=1&tgWebAppVersion=9.1&tgWebAppPlatform=ios`,
    `WebAppData=${DATA}&WebAppPlatform=ios`,
    `/events?WebAppData=${DATA}`,
    `/events#WebAppData=${DATA}`,
    `/events#tgWebAppData=${DATA}`,
    'section=WebAppData=no',
  ]
  const places = {
    'a browser': {},
    'Telegram': { TelegramWebviewProxy: {} },
    'old Telegram Desktop': { external: { notify: () => {} } },
    'the browser of Telegram for Android': { TelegramWebviewProxy: { resolveShare: () => {} } },
    'the browser of Telegram for iOS': { TelegramWebviewProxy: {}, webkit: { messageHandlers: { contentInterface: {} } } },
    'MAX': { WebViewHandler: {} },
    'a frame': { parent: {} },
  }

  const key = `${STORAGE_PREFIX}launch-hash`
  /** Where a page finds its launch: in the address, or after a reload in what it has kept. */
  const sources: Array<(hash: string) => void> = [
    hash => window.history.replaceState(null, '', `/${hash && `#${hash}`}`),
    hash => sessionStorage.setItem(key, hash),
    hash => window.history.replaceState({ [key]: hash }, '', '/'),
  ]

  for (const [place, globals] of Object.entries(places)) {
    it.each(hashes)(`in ${place}: #%s`, (hash) => {
      for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value)
      for (const putLaunch of sources) {
        root.className = ''
        sessionStorage.clear()
        window.history.replaceState(null, '', '/')
        putLaunch(hash)
        runAsInlineScript()

        const launch = findLaunch()
        expect(root.className).toBe(launch ? `mini-app-${launch.client}` : '')
      }
    })
  }
})
