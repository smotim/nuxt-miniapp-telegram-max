import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMaxSdk } from '../../src/runtime/client/adapters/max'
import { createPendingSdk } from '../../src/runtime/client/adapters/pending'
import { createTelegramSdk } from '../../src/runtime/client/adapters/telegram'
import { createWebSdk } from '../../src/runtime/client/adapters/web'
import type { MaxWebApp, MiniAppPopupParams, TelegramWebApp } from '../../src/runtime/types'

/*
 * What the end-to-end tests cannot show with the messengers' own scripts: old
 * clients, silence, and the limits of the popups. Everything else about the
 * scripts is tested there.
 */

const tap = () => window.dispatchEvent(new Event('pointerdown'))

afterEach(() => {
  // Gives up on the windows the test has left open: they would react to the taps of the next one.
  vi.setSystemTime(Date.now() + 10_000)
  tap()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Telegram's script in a client of the given version: like the real one, it has every method and throws from the newer ones. */
function telegram({ version = '9.1', ...overrides }: Partial<TelegramWebApp> = {}) {
  const isVersionAtLeast = (needed: string) => Number(version) >= Number(needed)
  const since = (needed: string) => vi.fn((..._args: unknown[]) => {
    if (!isVersionAtLeast(needed)) throw new Error('WebAppMethodUnsupported')
  })
  const raw = {
    initData: '',
    version,
    isVersionAtLeast,
    HapticFeedback: {},
    openLink: vi.fn(),
    openTelegramLink: vi.fn(),
    showPopup: since('6.2'),
    requestWriteAccess: since('6.9'),
    downloadFile: since('8.0'),
    shareMessage: since('8.0'),
    ...overrides,
  }
  return { raw, sdk: createTelegramSdk(raw) }
}

function max(overrides: Partial<MaxWebApp> = {}) {
  return createMaxSdk({ initData: '', platform: 'ios', ...overrides })
}

describe('an old Telegram client', () => {
  it('is not asked for what it cannot do, though its script has the methods', async () => {
    const { raw, sdk } = telegram({ version: '6.0' })

    expect(sdk.haptics.supported).toBe(false)
    expect(sdk.showPopup({ message: 'Hi' })).toBeNull()
    expect(sdk.showConfirm('Sure?')).toBeNull()
    expect(sdk.canSharePreparedMessage()).toBe(false)
    expect(await sdk.sharePreparedMessage('id')).toBe('unsupported')
    expect(await sdk.downloadFile('https://x/a.pdf', 'a.pdf')).toBe('unsupported')
    expect(sdk.canRequestWriteAccess()).toBe(false)
    expect(await sdk.requestWriteAccess()).toBe(false)
    for (const method of ['showPopup', 'shareMessage', 'downloadFile', 'requestWriteAccess'] as const) expect(raw[method]).not.toHaveBeenCalled()
  })
})

describe('a Telegram popup', () => {
  type Answer = (buttonId: string | null) => void

  function popups() {
    const open: Array<{ params: MiniAppPopupParams, answer: Answer }> = []
    const { sdk } = telegram({ showPopup: (params, answer) => {
      open.push({ params, answer: answer! })
    } })
    return { sdk, open }
  }

  it('answers with the button, or its type where it has no id, or null without a button', async () => {
    vi.useFakeTimers()
    const { sdk, open } = popups()
    const ask = () => sdk.showPopup({ message: 'Hi', buttons: [{ id: 'yes', type: 'default', text: 'Yes' }, { type: 'cancel' }] })

    const answers = [ask(), ask(), ask(), sdk.showPopup({ message: 'No buttons' })]
    for (const press of ['yes', 'cancel', null, 'ok']) {
      expect(open.at(-1)!.params.buttons!.map(button => button.id)).toContain(press ?? 'yes')
      open.at(-1)!.answer(press)
      await vi.advanceTimersByTimeAsync(200)
    }
    expect(await Promise.all(answers)).toEqual(['yes', 'cancel', null, 'ok'])
  })

  it('takes closing a confirm for a refusal', async () => {
    vi.useFakeTimers()
    const { sdk, open } = popups()
    const answers = [sdk.showConfirm('Sure?'), sdk.showConfirm('Sure?'), sdk.showConfirm('Sure?')]
    for (const press of ['ok', 'cancel', null]) {
      open.at(-1)!.answer(press)
      await vi.advanceTimersByTimeAsync(200)
    }
    expect(await Promise.all(answers)).toEqual([true, false, false])
  })

  it('waits for the one before it, and then a little: Android ignores popups in quick succession', async () => {
    vi.useFakeTimers()
    const { sdk, open } = popups()
    void sdk.showPopup({ message: 'first' })
    void sdk.showPopup({ message: 'second' })
    expect(open.map(popup => popup.params.message)).toEqual(['first'])

    open[0]!.answer('ok')
    await vi.advanceTimersByTimeAsync(199)
    expect(open).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(open.map(popup => popup.params.message)).toEqual(['first', 'second'])

    // One that is asked for in the pause waits for the rest of it.
    open[1]!.answer('ok')
    await vi.advanceTimersByTimeAsync(100)
    void sdk.showPopup({ message: 'third' })
    expect(open).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(100)
    expect(open).toHaveLength(3)
  })

  it.each<[string, MiniAppPopupParams]>([
    ['no message', { message: ' ' }],
    ['a long message', { message: 'x'.repeat(257) }],
    ['a long title', { title: 'x'.repeat(65), message: 'Hi' }],
    ['no buttons', { message: 'Hi', buttons: [] }],
    ['many buttons', { message: 'Hi', buttons: [{ type: 'ok' }, { type: 'ok' }, { type: 'ok' }, { type: 'ok' }] }],
    ['a long button', { message: 'Hi', buttons: [{ id: 'a', type: 'default', text: 'x'.repeat(65) }] }],
    ['a button without a text', { message: 'Hi', buttons: [{ id: 'a', type: 'destructive', text: '' }] }],
    ['a long id', { message: 'Hi', buttons: [{ id: 'x'.repeat(65), type: 'ok' }] }],
  ])('is left to the app when Telegram would refuse it: %s', (_, params) => {
    const { sdk, open } = popups()
    expect(sdk.showPopup(params)).toBeNull()
    expect(open).toEqual([])
  })

  it('is left to the app when the script refuses it, and does not hold up the next one', () => {
    let refuse = true
    const showPopup = vi.fn(() => {
      if (refuse) throw new Error('WebAppPopupOpened')
    })
    const { sdk } = telegram({ showPopup })
    expect(sdk.showPopup({ message: 'over a popup of the app itself' })).toBeNull()

    refuse = false
    expect(sdk.showPopup({ message: 'Hi' })).toBeInstanceOf(Promise)
    expect(showPopup).toHaveBeenCalledTimes(2)
  })
})

describe('a Telegram client that never answers', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('is given up on when the user is back at the page, and the script is told', async () => {
    const receiveEvent = vi.fn()
    vi.stubGlobal('Telegram', { WebView: { receiveEvent } })
    const { sdk, raw } = telegram()
    const settled = vi.fn()
    void sdk.sharePreparedMessage('id').then(settled)

    // A double tap, or a window on its way from a slow network.
    await vi.advanceTimersByTimeAsync(9_999)
    tap()
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    tap()
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toHaveBeenCalledExactlyOnceWith('failed')
    expect(receiveEvent).toHaveBeenCalledExactlyOnceWith('prepared_message_failed', { error: 'UNKNOWN_ERROR' })

    // Nothing is waiting any more: neither for a tap, nor for its turn.
    tap()
    expect(receiveEvent).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(200)
    void sdk.sharePreparedMessage('another')
    expect(raw.shareMessage).toHaveBeenLastCalledWith('another')
  })

  it('is a closed popup, a failed download and no write access', async () => {
    const { sdk } = telegram()
    const popup = sdk.showPopup({ message: 'Hi' })
    await vi.advanceTimersByTimeAsync(10_000)
    tap()
    expect(await popup).toBeNull()

    await vi.advanceTimersByTimeAsync(200)
    const download = sdk.downloadFile('https://x/a.pdf', 'a.pdf')
    await vi.advanceTimersByTimeAsync(10_000)
    tap()
    expect(await download).toBe('failed')

    await vi.advanceTimersByTimeAsync(200)
    const access = sdk.requestWriteAccess()
    await vi.advanceTimersByTimeAsync(10_000)
    tap()
    expect(await access).toBe(false)
  })
})

describe('links', () => {
  function openers() {
    const { raw, sdk: telegramSdk } = telegram()
    const openLink = vi.fn()
    const openMaxLink = vi.fn()
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    return { telegramSdk, maxSdk: max({ openLink, openMaxLink }), raw, openLink, openMaxLink, open }
  }

  it('of the messenger open inside it, the rest in the browser', () => {
    const { telegramSdk, maxSdk, raw, openLink, openMaxLink } = openers()

    for (const url of ['https://t.me/support', 'https://example.com/', 'http://t.me/support']) telegramSdk.openInternalLink(url)
    expect(vi.mocked(raw.openTelegramLink).mock.calls).toEqual([['https://t.me/support']])
    expect(vi.mocked(raw.openLink).mock.calls).toEqual([['https://example.com/'], ['http://t.me/support']])

    for (const url of ['https://max.ru/support', 'https://t.me/support']) maxSdk.openInternalLink(url)
    expect(openMaxLink.mock.calls).toEqual([['https://max.ru/support']])
    expect(openLink.mock.calls).toEqual([['https://t.me/support']])
  })

  it('reach the messenger absolute: it does not know the address of the page', () => {
    const { telegramSdk, maxSdk, raw, openLink } = openers()
    telegramSdk.openLink('/events/5')
    maxSdk.openLink('/events/5')
    expect(raw.openLink).toHaveBeenCalledWith(`${window.location.origin}/events/5`)
    expect(openLink).toHaveBeenCalledWith(`${window.location.origin}/events/5`)
  })

  it('to mail and phones go to the system: the messengers take only web links', () => {
    const { telegramSdk, maxSdk, raw, openLink, open } = openers()
    telegramSdk.openLink('mailto:a@example.com')
    maxSdk.openInternalLink('tel:+79990000000')
    expect(open.mock.calls).toEqual([['mailto:a@example.com', '_blank'], ['tel:+79990000000', '_blank']])
    expect(raw.openLink).not.toHaveBeenCalled()
    expect(openLink).not.toHaveBeenCalled()
  })

  it('to mail and phones do not wait for the messenger\'s script', () => {
    const { open } = openers()
    const { sdk } = createPendingSdk()
    sdk.openLink('mailto:a@example.com')
    sdk.openInternalLink('tel:+79990000000')
    expect(open.mock.calls).toEqual([['mailto:a@example.com', '_blank'], ['tel:+79990000000', '_blank']])
  })

  it('that would run in the page are ignored everywhere', () => {
    const { telegramSdk, maxSdk, raw, openLink, open } = openers()
    for (const sdk of [telegramSdk, maxSdk, createPendingSdk().sdk, createWebSdk()]) {
      sdk.openLink('javascript:alert(1)')
      sdk.openInternalLink('data:text/html,<script>alert(1)</script>')
    }
    expect(raw.openLink).not.toHaveBeenCalled()
    expect(openLink).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
  })

  it.each([
    ['the website', createWebSdk],
    ['a mini app whose script has not come', () => createPendingSdk().sdk],
  ])('open in a new tab of %s, without a way back to it', (_, createSdk) => {
    const tab = { opener: window }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    createSdk().openLink('https://example.com/')
    expect(open).toHaveBeenCalledWith('https://example.com/', '_blank')
    expect(tab.opener).toBeNull()
  })
})

describe('MAX', () => {
  const rejected = (code: string) => () => Promise.reject({ error: { code } })

  it('tells a client that lacks a method from a request that failed', async () => {
    const share = (code: string) => max({ shareMaxContent: rejected(code) }).sharePreparedMessage({ mid: 'mid.1', chatType: 'DIALOG' })
    expect(await share('client.web_app_max_share.not_supported')).toBe('unsupported')
    expect(await share('client.web_app_max_share.request_timeout')).toBe('failed')
    expect(await share('client.web_app_max_share.invalid_request')).toBe('failed')
    expect(await max().downloadFile('https://x/a.pdf', 'a.pdf')).toBe('unsupported')
  })

  it('gets an absolute address of the file', async () => {
    const downloadFile = vi.fn(() => Promise.resolve({ status: 'downloading' }))
    expect(await max({ downloadFile }).downloadFile('/files/a.pdf', 'a.pdf')).toBe('downloading')
    expect(downloadFile).toHaveBeenCalledWith(`${window.location.origin}/files/a.pdf`, 'a.pdf')
  })

  it('has haptics on phones only, and a rejected one is nobody\'s error', async () => {
    const impactOccurred = vi.fn(rejected('client.web_app_haptic_feedback_impact.not_supported'))
    const phone = max({ HapticFeedback: { impactOccurred } })
    expect(phone.haptics.supported).toBe(true)
    expect(() => phone.haptics.impact('light')).not.toThrow()
    await impactOccurred.mock.results[0]!.value.catch(() => {})

    const desktop = max({ platform: 'desktop', HapticFeedback: { impactOccurred } })
    expect(desktop.haptics.supported).toBe(false)
    desktop.haptics.impact('light')
    expect(impactOccurred).toHaveBeenCalledOnce()
  })

  it('has no native dialogs and no write access request', async () => {
    expect(max().showPopup({ message: 'Hi' })).toBeNull()
    expect(max().showConfirm('Sure?')).toBeNull()
    expect(max().canRequestWriteAccess()).toBe(false)
    expect(await max().requestWriteAccess()).toBe(false)
  })

  it('switches vertical swipes, which its SDK has but does not document', () => {
    const disableVerticalSwipes = vi.fn(() => Promise.resolve({}))
    max({ disableVerticalSwipes }).setVerticalSwipes(false)
    expect(disableVerticalSwipes).toHaveBeenCalled()
  })
})
