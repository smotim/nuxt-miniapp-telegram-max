import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  findLaunch,
  keepLaunch,
  keepLaunchInHistory,
  restartOnNewLaunch,
  stripLaunchHash,
  withLaunchHash,
} from '../../src/runtime/client/launch'

const INIT_DATA = 'auth_date=1761580800&query_id=AAH&user=%7B%22id%22%3A1%7D&hash=abc123'
const TELEGRAM = `tgWebAppData=${encodeURIComponent(INIT_DATA)}&tgWebAppVersion=9.1&tgWebAppPlatform=ios`
const MAX = `WebAppData=${encodeURIComponent(INIT_DATA)}&WebAppPlatform=android&WebAppVersion=26.2.0`

function open(hash: string, state: unknown = null) {
  window.history.replaceState(state, '', `/page?tab=1${hash ? `#${hash}` : ''}`)
}

beforeEach(() => {
  sessionStorage.clear()
  open('')
  vi.stubGlobal('TelegramWebviewProxy', {})
  vi.stubGlobal('WebViewHandler', {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('findLaunch', () => {
  it('is null on the website', () => {
    expect(findLaunch()).toBeNull()
    open('section=WebAppData=no')
    expect(findLaunch()).toBeNull()
  })

  it('tells Telegram from MAX by the parameter names', () => {
    open(TELEGRAM)
    expect(findLaunch()).toEqual({ client: 'telegram', hash: TELEGRAM, initData: INIT_DATA, reloaded: false })
    open(MAX)
    expect(findLaunch()).toEqual({ client: 'max', hash: MAX, initData: INIT_DATA, reloaded: false })
  })

  it('takes a launch without data from Telegram only: the parameter names of MAX are generic', () => {
    open('tgWebAppVersion=9.1&tgWebAppPlatform=ios')
    expect(findLaunch()).toMatchObject({ client: 'telegram', initData: '' })
    open('WebAppPlatform=1')
    expect(findLaunch()).toBeNull()
  })

  it('is a launch without data when that was cut short and the tab knows no other', () => {
    open(decodeURIComponent(TELEGRAM))
    expect(findLaunch()).toMatchObject({ client: 'telegram', initData: '', reloaded: false })
  })

  it('finds the parameters after the fragment of the app', () => {
    open(`/events?${TELEGRAM}`)
    expect(findLaunch()).toMatchObject({ client: 'telegram', hash: TELEGRAM, initData: INIT_DATA })
    open(`map=1&${TELEGRAM}`)
    expect(findLaunch()).toMatchObject({ client: 'telegram', hash: TELEGRAM, initData: INIT_DATA })
  })

  it('finds them behind a second #, which the script of MAX itself cannot read', () => {
    open(`/events#${MAX}`)
    expect(findLaunch()).toMatchObject({ client: 'max', hash: MAX, initData: INIT_DATA })

    open(`/events?WebAppStartParam=event_5#${MAX}`)
    expect(findLaunch()).toMatchObject({ client: 'max', hash: `WebAppStartParam=event_5&${MAX}`, initData: INIT_DATA })
    stripLaunchHash()
    expect(window.location.hash).toBe('#/events')
  })

  it('takes the launch from a script the app has put on the page itself', () => {
    vi.stubGlobal('Telegram', { WebApp: { initData: INIT_DATA } })
    expect(findLaunch()).toMatchObject({ client: 'telegram', initData: INIT_DATA, reloaded: false })
    keepLaunch(findLaunch()!)
    expect(findLaunch()).toMatchObject({ client: 'telegram', initData: INIT_DATA, reloaded: true })
  })
})

describe('findLaunch after a reload', () => {
  it('is the launch of the tab', () => {
    open(MAX)
    keepLaunch(findLaunch()!)
    open('')
    expect(findLaunch()).toEqual({ client: 'max', hash: MAX, initData: INIT_DATA, reloaded: true })
  })

  it('is the launch of the history entry where the storage is blocked', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('Access is denied', 'SecurityError')
    })
    open(MAX, { position: 3 })
    expect(keepLaunch(findLaunch()!)).toBe(false)
    keepLaunchInHistory(findLaunch()!)

    expect(window.history.state.position).toBe(3)
    open('', window.history.state)
    expect(findLaunch()).toMatchObject({ client: 'max', initData: INIT_DATA, reloaded: true })
  })

  it('tells another launch from the same one left in the address', () => {
    open(TELEGRAM)
    keepLaunch(findLaunch()!)
    expect(findLaunch()!.reloaded).toBe(true)

    open(TELEGRAM.replace('abc123', 'def456'))
    expect(findLaunch()!.reloaded).toBe(false)
    open(MAX)
    expect(findLaunch()).toMatchObject({ client: 'max', reloaded: false })
  })

  it('does not carry data over to a launch that came without it', () => {
    open(TELEGRAM)
    keepLaunch(findLaunch()!)
    open('tgWebAppVersion=9.1&tgWebAppPlatform=ios')
    expect(findLaunch()!.initData).toBe('')
  })

  // What vue-router leaves of the hash once it has decoded and written it back.
  it.each([
    ['Telegram', TELEGRAM],
    ['MAX', MAX],
  ])('goes back to the launch of the tab when the address was rewritten: %s', (_, hash) => {
    open(hash)
    keepLaunch(findLaunch()!)
    open(decodeURIComponent(hash))
    expect(findLaunch()).toMatchObject({ hash, initData: INIT_DATA, reloaded: true })
  })
})

describe('findLaunch without a messenger around the page', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('is the website: anyone can put launch parameters into a link', () => {
    open(TELEGRAM)
    expect(findLaunch()).toBeNull()
    open(MAX)
    expect(findLaunch()).toBeNull()
  })

  it('is the website in the browser Telegram opens links in, though it has the bridge', () => {
    open(TELEGRAM)
    vi.stubGlobal('TelegramWebviewProxy', { postEvent: () => {}, resolveShare: () => {} })
    expect(findLaunch()).toBeNull()

    vi.stubGlobal('TelegramWebviewProxy', { postEvent: () => {} })
    vi.stubGlobal('webkit', { messageHandlers: { performAction: {}, contentInterface: {} } })
    expect(findLaunch()).toBeNull()

    vi.stubGlobal('webkit', { messageHandlers: { performAction: {} } })
    expect(findLaunch()!.client).toBe('telegram')
  })

  it('takes only the bridge of the same messenger', () => {
    open(TELEGRAM)
    vi.stubGlobal('WebViewHandler', {})
    expect(findLaunch()).toBeNull()
    vi.stubGlobal('external', { notify: () => {} })
    expect(findLaunch()!.client).toBe('telegram')
  })

  it('takes a frame for the web version of a messenger', () => {
    vi.stubGlobal('parent', {})
    open(TELEGRAM)
    expect(findLaunch()!.client).toBe('telegram')
    open(MAX)
    expect(findLaunch()!.client).toBe('max')
  })
})

describe('the launch hash in the address', () => {
  it('leaves the fragment of the app and the query', () => {
    open(`/events?${TELEGRAM}`)
    stripLaunchHash()
    expect(window.location.search + window.location.hash).toBe('?tab=1#/events')

    open(MAX)
    stripLaunchHash()
    expect(window.location.hash).toBe('')

    open('comments')
    stripLaunchHash()
    expect(window.location.hash).toBe('#comments')
  })

  it('comes back for the script of the messenger only', async () => {
    open('comments')
    const launch = { client: 'telegram' as const, hash: TELEGRAM, initData: INIT_DATA }
    const seen = await withLaunchHash(launch, async () => window.location.hash)

    expect(seen).toBe(`#${TELEGRAM}`)
    expect(window.location.hash).toBe('#comments')
  })

  it('does not undo a navigation made meanwhile', async () => {
    const launch = { client: 'telegram' as const, hash: TELEGRAM, initData: INIT_DATA }
    await withLaunchHash(launch, async () => window.history.pushState(null, '', '/events/5#top'))
    expect(window.location.pathname + window.location.hash).toBe('/events/5#top')
  })

  it('may stay as it is: WebKit refuses to change it more than 100 times in 10 seconds', async () => {
    open(TELEGRAM)
    const launch = findLaunch()!
    vi.spyOn(History.prototype, 'replaceState').mockImplementation(() => {
      throw new DOMException('Attempt to use history.replaceState() more than 100 times per 10 seconds', 'SecurityError')
    })

    expect(stripLaunchHash).not.toThrow()
    expect(() => keepLaunchInHistory(launch)).not.toThrow()
    expect(await withLaunchHash({ ...launch, hash: MAX }, async () => 'done')).toBe('done')
  })

  it('changes unseen by a tracker that wraps the methods of history', async () => {
    open(TELEGRAM)
    const launch = findLaunch()!
    const wrapper = vi.spyOn(window.history, 'replaceState')

    stripLaunchHash()
    expect(window.location.hash).toBe('')
    expect(await withLaunchHash(launch, async () => window.location.hash)).toBe(`#${TELEGRAM}`)
    keepLaunchInHistory(launch)
    expect(window.location.hash).toBe('')
    expect(wrapper).not.toHaveBeenCalled()
  })
})

describe('restartOnNewLaunch', () => {
  function arrive(hash: string) {
    open(hash)
    window.dispatchEvent(new Event('hashchange'))
  }

  it('starts the page over for another launch, not for the one it has', () => {
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {})
    open(TELEGRAM)
    restartOnNewLaunch(findLaunch())

    arrive(TELEGRAM)
    arrive('comments')
    expect(reload).not.toHaveBeenCalled()

    arrive(TELEGRAM.replace('abc123', 'def456'))
    expect(reload).toHaveBeenCalledOnce()

    // Without a messenger around the page it is a link, not a launch.
    vi.unstubAllGlobals()
    arrive(TELEGRAM.replace('abc123', 'ghi789'))
    expect(reload).toHaveBeenCalledOnce()
  })
})
