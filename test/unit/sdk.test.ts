import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Launch } from '../../src/runtime/client/launch'
import { connectSdk } from '../../src/runtime/client/sdk'

const SRC = 'https://telegram.test/sdk.js'
const launch: Launch = { client: 'telegram', hash: 'tgWebAppData=x&tgWebAppVersion=9.1', initData: '' }
const sdk = { initData: '' }

/** The page's elements, in place of a browser that loads them: the test answers for the network. */
let added: Array<HTMLLinkElement | HTMLScriptElement>
const files = () => added.filter(element => element.tagName === 'LINK')
const scripts = () => added.filter(element => element.tagName === 'SCRIPT')

async function answer(element: HTMLElement | undefined, event: 'load' | 'error') {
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
    vi.stubGlobal('Telegram', { WebApp: sdk })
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

    vi.stubGlobal('Telegram', { WebApp: sdk })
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
    vi.stubGlobal('Telegram', { WebApp: sdk })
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
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(files()).toHaveLength(3)

    // The timers of the attempts that came early are gone.
    expect(vi.getTimerCount()).toBe(0)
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
})

describe('connectSdk in an app that has the script itself', () => {
  /** As in Telegram's guide: not the address of the module. */
  function tagOfApp(async: boolean): HTMLScriptElement {
    const tag = document.createElement('script')
    tag.async = async
    vi.spyOn(document, 'scripts', 'get').mockReturnValue([tag] as unknown as HTMLCollectionOf<HTMLScriptElement>)
    vi.spyOn(tag, 'src', 'get').mockReturnValue('https://telegram.org/js/telegram-web-app.js?65')
    return tag
  }

  it('waits for an async tag on its way instead of running the script twice', async () => {
    const attach = vi.fn()
    const tag = tagOfApp(true)
    const connected = connectSdk(launch, SRC, attach)
    await vi.advanceTimersByTimeAsync(0)
    expect(added).toEqual([])

    vi.stubGlobal('Telegram', { WebApp: sdk })
    await answer(tag, 'load')
    await connected
    expect(attach).toHaveBeenCalledExactlyOnceWith(sdk)
    expect(added).toEqual([])
  })

  it('does not wait for a tag the browser has already dealt with', async () => {
    tagOfApp(false)
    void connectSdk(launch, SRC, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    expect(files()).toHaveLength(1)
  })

  it('goes over to the copy the app runs later: the messenger talks to that one', async () => {
    vi.stubGlobal('Telegram', { WebApp: sdk })
    const attach = vi.fn()
    await connectSdk(launch, SRC, attach)
    // Anything that loads, an image too.
    document.dispatchEvent(new Event('load'))
    expect(attach).toHaveBeenCalledOnce()

    const copy = { ...sdk }
    vi.stubGlobal('Telegram', { WebApp: copy })
    document.dispatchEvent(new Event('load'))
    document.dispatchEvent(new Event('load'))
    expect(attach.mock.calls.map(([attached]) => attached)).toEqual([sdk, copy])
    expect(attach.mock.lastCall![0]).toBe(copy)
  })

  it('stays with the first copy in a frame: the web version talks to every one', async () => {
    vi.stubGlobal('parent', {})
    vi.stubGlobal('Telegram', { WebApp: sdk })
    const attach = vi.fn()
    await connectSdk(launch, SRC, attach)

    vi.stubGlobal('Telegram', { WebApp: { ...sdk } })
    document.dispatchEvent(new Event('load'))
    expect(attach).toHaveBeenCalledOnce()
  })
})
