import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Launch } from '../../src/runtime/client/launch'
import { connectSdk } from '../../src/runtime/client/sdk'
import type { MessengerClient } from '../../src/runtime/types'

const SRC = 'https://telegram.test/sdk.js'
const launch: Launch = { client: 'telegram', hash: 'tgWebAppData=x&tgWebAppVersion=9.1', initData: 'x' }
const sdk = { initData: 'x' }

/** What the script of a messenger leaves on the page. */
const leaveSdk: Record<MessengerClient, (sdk: object) => void> = {
  telegram: sdk => vi.stubGlobal('Telegram', { WebApp: sdk }),
  max: sdk => vi.stubGlobal('WebApp', sdk),
}

/** The page's elements, in place of a browser that loads them: the test answers for the network. */
let added: Array<HTMLLinkElement | HTMLScriptElement>
const files = () => added.filter(element => element.tagName === 'LINK')
const scripts = () => added.filter(element => element.tagName === 'SCRIPT')

async function answer(element: HTMLElement | undefined, event: 'load' | 'error') {
  // In a page the document hears of it first.
  document.dispatchEvent(new Event(event))
  element!.dispatchEvent(new Event(event))
  // Whatever the answer leads to happens in promises, a few levels deep.
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

beforeEach(() => {
  vi.useFakeTimers()
  added = []
  document.head.innerHTML = ''
  vi.spyOn(document.head, 'appendChild').mockImplementation((element) => {
    added.push(element as HTMLScriptElement)
    return element
  })
  window.history.replaceState(null, '', '/events/5#top')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('connectSdk', () => {
  it('takes an SDK that is already on the page', async () => {
    leaveSdk.telegram(sdk)
    const attach = vi.fn()
    await connectSdk(launch, SRC, attach)

    expect(attach).toHaveBeenCalledExactlyOnceWith(sdk)
    expect(added).toEqual([])
  })

  it('fetches the file first and puts the launch into the address only while the script runs', async () => {
    const attach = vi.fn()
    const connected = connectSdk(launch, SRC, attach)
    await vi.advanceTimersByTimeAsync(0)
    expect(files()).toHaveLength(1)
    expect(window.location.hash).toBe('#top')

    await answer(files()[0], 'load')
    expect((scripts()[0] as HTMLScriptElement).src).toBe(SRC)
    expect(window.location.hash).toBe(`#${launch.hash}`)

    leaveSdk.telegram(sdk)
    await answer(scripts()[0], 'load')
    await connected
    expect(attach).toHaveBeenCalledExactlyOnceWith(sdk)
    expect(window.location.pathname + window.location.hash).toBe('/events/5#top')
  })

  it('resolves with the first failure and tries again later, less and less often', async () => {
    const attach = vi.fn()
    const connected = connectSdk(launch, SRC, attach)
    await vi.advanceTimersByTimeAsync(0)
    await answer(files()[0], 'error')
    await connected

    await vi.advanceTimersByTimeAsync(4_999)
    expect(files()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(files()).toHaveLength(2)

    await answer(files()[1], 'error')
    await vi.advanceTimersByTimeAsync(9_999)
    expect(files()).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(files()).toHaveLength(3)

    await answer(files()[2], 'load')
    leaveSdk.telegram(sdk)
    await answer(scripts()[0], 'load')
    expect(attach).toHaveBeenCalledExactlyOnceWith(sdk)
    // An address of its own for every attempt, and the script at the address of its file.
    expect(files().map(file => (file as HTMLLinkElement).href)).toEqual([SRC, `${SRC}?retry=1`, `${SRC}?retry=2`])
    expect((scripts()[0] as HTMLScriptElement).src).toBe(`${SRC}?retry=2`)
  })

  it('tries again at once when the network or the user is back', async () => {
    void connectSdk(launch, SRC, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    await answer(files()[0], 'error')
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(files()).toHaveLength(2)

    await answer(files()[1], 'error')
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(files()).toHaveLength(2)

    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(files()).toHaveLength(3)

    // The timers of the attempts that came early are gone.
    expect(vi.getTimerCount()).toBe(0)
  })

  it('waits for five minutes at most, however often it has tried', async () => {
    void connectSdk(launch, SRC, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    // Where the script is blocked, every return of the user to the app is one more attempt.
    for (let attempt = 0; attempt < 40; attempt++) {
      await answer(files().at(-1), 'error')
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(0)
    }
    expect(files()).toHaveLength(41)

    await answer(files().at(-1), 'error')
    await vi.advanceTimersByTimeAsync(299_999)
    expect(files()).toHaveLength(41)
    await vi.advanceTimersByTimeAsync(1)
    expect(files()).toHaveLength(42)
  })

  it('tries again when the script fails after its file has come', async () => {
    const connected = connectSdk(launch, SRC, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    await answer(files()[0], 'load')
    await answer(scripts()[0], 'error')
    await connected

    await vi.advanceTimersByTimeAsync(5_000)
    expect(files()).toHaveLength(2)
  })

  it('does not run a script again that left no SDK behind', async () => {
    const attach = vi.fn()
    const connected = connectSdk(launch, SRC, attach)
    await vi.advanceTimersByTimeAsync(0)
    await answer(files()[0], 'load')
    await answer(scripts()[0], 'load')
    await connected

    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(files()).toHaveLength(1)
    expect(attach).not.toHaveBeenCalled()
  })

  it('does not ask again for a script the page may not add', async () => {
    const connected = connectSdk(launch, SRC, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    vi.spyOn(HTMLScriptElement.prototype, 'src', 'set').mockImplementation(() => {
      throw new TypeError('This document requires \'TrustedScriptURL\' assignment.')
    })
    await answer(files()[0], 'load')
    await connected

    await vi.advanceTimersByTimeAsync(3_600_000)
    expect(files()).toHaveLength(1)
    expect(window.location.hash).toBe('#top')
  })
})

describe('connectSdk in an app that has the script itself', () => {
  /** With the addresses of the messengers' guides, which need not be the one of the module. */
  function tagOfApp({ client = 'telegram', async = true }: { client?: MessengerClient, async?: boolean } = {}): HTMLScriptElement {
    const addresses = { telegram: 'https://telegram.org/js/telegram-web-app.js?65', max: 'https://st.max.ru/js/max-web-app.js' }
    const tag = document.createElement('script')
    tag.async = async
    vi.spyOn(tag, 'src', 'get').mockReturnValue(addresses[client])
    vi.spyOn(document, 'scripts', 'get').mockReturnValue([tag] as unknown as HTMLCollectionOf<HTMLScriptElement>)
    return tag
  }

  /** A tag of the app has loaded; to the module it is anything that loads, an image too. */
  function run(copy: object, client: MessengerClient = 'telegram') {
    leaveSdk[client](copy)
    document.dispatchEvent(new Event('load'))
  }

  it.each<Launch>([
    launch,
    { client: 'max', hash: 'WebAppData=x&WebAppPlatform=android', initData: 'x' },
  ])('waits for a tag on its way instead of running the script twice: $client', async (launch) => {
    const attach = vi.fn()
    const tag = tagOfApp({ client: launch.client })
    const connected = connectSdk(launch, SRC, attach)
    await vi.advanceTimersByTimeAsync(0)
    leaveSdk[launch.client](sdk)
    await answer(tag, 'load')
    await connected

    expect(attach).toHaveBeenCalledExactlyOnceWith(sdk)
    expect(added).toEqual([])
  })

  it('asks for the script itself when that tag fails', async () => {
    const tag = tagOfApp()
    void connectSdk(launch, SRC, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(added).toEqual([])
    await answer(tag, 'error')
    expect(files()).toHaveLength(1)
  })

  it('does not wait for a tag whose file has come or failed by now', async () => {
    const tag = tagOfApp()
    vi.spyOn(performance, 'getEntriesByName').mockImplementation(name => name === tag.src ? [{} as PerformanceEntry] : [])
    void connectSdk(launch, SRC, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(files()).toHaveLength(1)
  })

  it('waits for five seconds at most: not every browser tells of a tag that has failed', async () => {
    tagOfApp()
    void connectSdk(launch, SRC, vi.fn())
    // The user sees the page only now. The tag may be on its way all the same.
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(4_999)
    expect(added).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(files()).toHaveLength(1)
  })

  it('does not wait for a tag the browser has already dealt with', async () => {
    tagOfApp({ async: false })
    void connectSdk(launch, SRC, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(files()).toHaveLength(1)

    tagOfApp()
    leaveSdk.telegram(sdk)
    const connected = vi.fn()
    void connectSdk(launch, SRC, vi.fn()).then(connected)
    await vi.advanceTimersByTimeAsync(0)
    expect(connected).toHaveBeenCalled()
  })

  it('takes the copy of the app when that comes first, and does not run the script again', async () => {
    const attach = vi.fn()
    const connected = connectSdk(launch, SRC, attach)
    await vi.advanceTimersByTimeAsync(0)
    run(sdk)
    expect(attach).toHaveBeenCalledExactlyOnceWith(sdk)

    await answer(files()[0], 'load')
    await connected
    expect(scripts()).toEqual([])
    expect(attach).toHaveBeenCalledOnce()
  })

  it('goes over to the copy the app runs later: the messenger talks to that one', async () => {
    const attach = vi.fn()
    leaveSdk.telegram(sdk)
    await connectSdk(launch, SRC, attach)
    run(sdk)
    expect(attach).toHaveBeenCalledOnce()

    const copy = { ...sdk }
    run(copy)
    run(copy)
    expect(attach).toHaveBeenCalledTimes(2)
    expect(attach.mock.lastCall![0]).toBe(copy)
  })

  const blindTelegram = { initData: '', platform: 'unknown' }

  it.each<{ name: string, launch: Launch, blind: object, sdk: object }>([
    { name: 'with init data', launch, blind: blindTelegram, sdk },
    {
      name: 'from a keyboard button in Telegram, without init data',
      launch: { client: 'telegram', hash: 'tgWebAppVersion=9.1&tgWebAppPlatform=ios', initData: '' },
      blind: blindTelegram,
      sdk: { initData: '', platform: 'ios' },
    },
    {
      name: 'in MAX, with init data cut short',
      launch: { client: 'max', hash: 'WebAppData=auth_date&WebAppPlatform=android', initData: '' },
      blind: { initData: null, platform: null },
      sdk: { initData: 'auth_date', platform: 'android' },
    },
  ])('does not take a copy that ran without the launch in the address: a launch $name', async ({ launch, blind, sdk }) => {
    const attach = vi.fn()
    const connected = connectSdk(launch, SRC, attach)
    await vi.advanceTimersByTimeAsync(0)
    run(blind, launch.client)
    await answer(files()[0], 'load')
    expect(attach).not.toHaveBeenCalled()

    leaveSdk[launch.client](sdk)
    await answer(scripts()[0], 'load')
    await connected
    expect(attach).toHaveBeenCalledExactlyOnceWith(sdk)
  })

  it('takes any copy when a launch cut short has nothing to tell them by', async () => {
    const attach = vi.fn()
    leaveSdk.telegram(blindTelegram)
    await connectSdk({ ...launch, hash: 'tgWebAppData=query_id', initData: '' }, SRC, attach)
    expect(attach).toHaveBeenCalledOnce()
    expect(added).toEqual([])
  })

  it('stays with the first copy in a frame: the web version talks to every one', async () => {
    vi.stubGlobal('parent', {})
    leaveSdk.telegram(sdk)
    const attach = vi.fn()
    await connectSdk(launch, SRC, attach)

    leaveSdk.telegram({ ...sdk })
    document.dispatchEvent(new Event('load'))
    expect(attach).toHaveBeenCalledOnce()
  })
})
