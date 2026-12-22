import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { setup, url } from '@nuxt/test-utils/e2e'
import type { NuxtPage } from '@nuxt/test-utils/e2e'
import {
  atStart,
  blockScript,
  colorScheme,
  createWebview,
  fromMax,
  fromTelegram,
  holdScript,
  maxLaunch,
  requestsForScripts,
  sent,
  setSystemColorScheme,
  telegramLaunch,
  telegramVersion,
  text,
  waitForSent,
  waitForText,
} from './messenger'
import type { LaunchOptions } from './messenger'
import { SCRIPTS } from './scripts'

async function openInTelegram(options?: LaunchOptions): Promise<NuxtPage> {
  const page = await createWebview('telegram')
  await page.goto(telegramLaunch(options), { waitUntil: 'networkidle' })
  return page
}

async function openInMax(): Promise<NuxtPage> {
  const page = await createWebview('max')
  await page.goto(maxLaunch(), { waitUntil: 'networkidle' })
  return page
}

describe('the SDK of a messenger', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/basic', import.meta.url)),
    browser: true,
  })

  describe('that does not come in time', () => {
    it('leaves the app to go on as the website, with init data and the start parameter', async () => {
      const page = await createWebview('telegram')
      await blockScript(page, 'telegram')
      await page.goto(telegramLaunch({ startParam: 'lecture_42' }), { waitUntil: 'networkidle' })

      expect(await text(page, 'client')).toBe('telegram')
      expect(await text(page, 'sdk-missing')).toBe('true')
      expect(await text(page, 'start-param')).toBe('lecture_42')
      expect(new URL(page.url()).hash).toBe('')
      await page.click('[data-test="check-server"]')
      await waitForText(page, 'server', 'telegram:Ann')
    })

    it('comes with the network, and takes over what the app has asked for without it', async () => {
      const page = await createWebview('telegram')
      const restoreNetwork = await blockScript(page, 'telegram')
      await page.goto(telegramLaunch({ path: '/?tab=1' }), { waitUntil: 'networkidle' })
      await page.click('[data-test="open-modal"]')
      await page.waitForSelector('[data-test="modal"]')

      restoreNetwork()
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      await waitForText(page, 'sdk-missing', 'false')

      // As of the launch, though the address has not had it for long.
      expect(await telegramVersion(page)).toBe('9.1')
      expect(await sent(page, 'web_app_ready')).toHaveLength(1)
      expect(page.url()).toBe(url('/?tab=1'))

      await fromTelegram(page, 'back_button_pressed')
      await page.waitForSelector('[data-test="modal"]', { state: 'detached' })
      expect(await waitForSent(page, 'web_app_setup_back_button', 2)).toEqual({ is_visible: false })
    })

    it('does not hold the app back for longer than sdkTimeout, and is connected when it comes', async () => {
      const page = await createWebview('telegram')
      const letThrough = await holdScript(page, 'telegram')
      const requests = requestsForScripts(page)
      await page.goto(telegramLaunch(), { waitUntil: 'domcontentloaded' })
      await waitForText(page, 'sdk-missing', 'true')

      letThrough()
      await waitForText(page, 'sdk-missing', 'false')
      expect(await telegramVersion(page)).toBe('9.1')
      expect(await sent(page, 'web_app_ready')).toHaveLength(1)
      expect(requests).toHaveLength(1)
    })

    it('knows the launch after a reload', async () => {
      const page = await createWebview('telegram')
      const restoreNetwork = await blockScript(page, 'telegram')
      await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })
      restoreNetwork()
      await page.reload({ waitUntil: 'networkidle' })

      expect(await text(page, 'sdk-missing')).toBe('false')
      expect(await telegramVersion(page)).toBe('9.1')
    })

    it('leaves the theme of Telegram for the next launch to start with', async () => {
      const page = await openInTelegram()
      await blockScript(page, 'telegram')
      await page.reload({ waitUntil: 'networkidle' })
      expect(await text(page, 'sdk-missing')).toBe('true')
      expect(await colorScheme(page)).toBe('light')

      await page.reload({ waitUntil: 'networkidle' })
      expect(await atStart(page)).toEqual(['mini-app-telegram', 'dark'])
    })

    it('does not stop the app where the page may not add a script by its address', async () => {
      const page = await createWebview('telegram')
      await page.route(url('/'), async (route) => {
        const response = await route.fetch()
        await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': 'require-trusted-types-for \'script\'' } })
      })
      await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })

      expect(await text(page, 'user')).toBe('Ann')
      expect(await text(page, 'sdk-missing')).toBe('true')
    })
  })

  describe('from a tag of the app itself', () => {
    /** The tag, which has a version in its address, is slow enough for an app that does not wait for it to have started. */
    async function createWebviewWithSlowTag(): Promise<NuxtPage> {
      const page = await createWebview('telegram')
      await page.route(({ search }) => search === '?65', async (route) => {
        await sleep(500)
        await route.fallback()
      })
      return page
    }

    it('does not run twice', async () => {
      const page = await createWebviewWithSlowTag()
      await page.goto(telegramLaunch({ path: '/own-script' }), { waitUntil: 'networkidle' })

      expect(await text(page, 'sdk-missing')).toBe('false')
      expect(await page.locator('script[src*="telegram-web-app.js"]').count()).toBe(1)
    })

    it('knows the launch also where the address of the module is out of reach', async () => {
      const page = await createWebviewWithSlowTag()
      await page.route(SCRIPTS.telegram, route => route.abort())
      await page.goto(telegramLaunch({ path: '/own-script' }), { waitUntil: 'networkidle' })

      expect(await text(page, 'sdk-missing')).toBe('false')
      expect(await telegramVersion(page)).toBe('9.1')
    })
  })

  it('gives way to a copy the app runs later, which the messenger talks to from then on', async () => {
    const page = await openInTelegram({ path: '/events/5' })
    await page.click('[data-test="to-next"]')
    await waitForText(page, 'event', '6')
    await page.addScriptTag({ url: 'https://telegram.org/js/telegram-web-app.js?65' })

    await fromTelegram(page, 'back_button_pressed')
    await waitForText(page, 'event', '5')
    const confirmed = page.evaluate(() => window.__miniApp.sdk.showConfirm('Sure?'))
    await waitForSent(page, 'web_app_open_popup')
    await fromTelegram(page, 'popup_closed', { button_id: 'ok' })
    expect(await confirmed).toBe(true)
    expect(await sent(page, 'web_app_ready')).toHaveLength(1)
  })

  describe('and its back button', () => {
    it('goes to a modal while it is open', async () => {
      const page = await openInTelegram()
      await page.click('[data-test="open-modal"]')
      await page.waitForSelector('[data-test="modal"]')

      await fromTelegram(page, 'back_button_pressed')
      await page.waitForSelector('[data-test="modal"]', { state: 'detached' })
      await waitForSent(page, 'web_app_setup_back_button', 3)

      expect(await sent(page, 'web_app_setup_back_button')).toEqual([{ is_visible: false }, { is_visible: true }, { is_visible: false }])
    })

    it('goes to a modal that was there before its page', async () => {
      const page = await openInTelegram({ path: '/events/5?modal=1' })
      await page.click('[data-test="to-next"]')
      await waitForText(page, 'event', '6')
      await page.goBack()
      await page.waitForSelector('[data-test="modal"]')

      await fromTelegram(page, 'back_button_pressed')
      await page.waitForSelector('[data-test="modal"]', { state: 'detached' })
      expect(await text(page, 'event')).toBe('5')
    })

    it('does not blink between pages', async () => {
      const page = await openInTelegram({ path: '/events/5' })
      await page.click('[data-test="to-next"]')
      await waitForText(page, 'event', '6')
      await fromTelegram(page, 'back_button_pressed')
      await waitForText(page, 'event', '5')
      expect(await sent(page, 'web_app_setup_back_button')).toEqual([{ is_visible: false }, { is_visible: true }])

      await page.click('[data-test="to-home"]')
      expect(await waitForSent(page, 'web_app_setup_back_button', 3)).toEqual({ is_visible: false })
    })

    it('does not stay from a page that was there before a load of another one', async () => {
      const page = await openInTelegram({ path: '/events/5' })
      await waitForSent(page, 'web_app_setup_back_button', 2)

      await page.goto(url('/'), { waitUntil: 'networkidle' })
      expect(await sent(page, 'web_app_setup_back_button')).toEqual([{ is_visible: false }])
    })

    it('is one press for one layer, also with a handler of the app itself', async () => {
      const page = await openInMax()
      expect(await page.evaluate(() => {
        const { sdk } = window.__miniApp
        const pressed: string[] = []
        sdk.pushBackButton(() => pressed.push('page'))
        const release = sdk.pushBackButton(() => {
          pressed.push('modal')
          release()
        })
        // With another handler around, the script also calls those that are added during the press.
        sdk.raw!.BackButton!.onClick!(() => pressed.push('own'))
        const { WebApp } = window as unknown as { WebApp: { sendEvent(event: string, data: string): void } }
        WebApp.sendEvent('WebAppBackButtonPressed', '{}')
        return pressed
      })).toEqual(['modal', 'own'])
    })
  })

  describe('in Telegram', () => {
    it('answers a popup with the pressed button, one popup after another', async () => {
      const page = await openInTelegram()
      const answers = page.evaluate(() => Promise.all([
        window.__miniApp.sdk.showPopup({ message: 'Delete?', buttons: [{ id: 'yes', type: 'destructive', text: 'Delete' }, { type: 'cancel' }] }),
        window.__miniApp.sdk.showConfirm('Sure?'),
        window.__miniApp.sdk.showPopup({ title: 'Done', message: 'Gone' }),
      ]))

      expect(await waitForSent(page, 'web_app_open_popup')).toEqual({
        message: 'Delete?',
        buttons: [{ id: 'yes', type: 'destructive', text: 'Delete' }, { id: 'cancel', type: 'cancel' }],
      })
      await fromTelegram(page, 'popup_closed', { button_id: 'cancel' })
      await waitForSent(page, 'web_app_open_popup', 2)
      await fromTelegram(page, 'popup_closed', { button_id: 'ok' })
      await waitForSent(page, 'web_app_open_popup', 3)
      // Closed without a button.
      await fromTelegram(page, 'popup_closed')

      expect(await answers).toEqual(['cancel', true, null])
    })

    it('says what became of a message to share', async () => {
      const page = await openInTelegram()
      const statuses = page.evaluate(async () => {
        const { sdk } = window.__miniApp
        const share = () => sdk.client === 'telegram' ? sdk.sharePreparedMessage('prepared') : null
        return [await share(), await share(), await share(), await share()]
      })

      const answers: Array<[string, Record<string, unknown>?]> = [
        ['prepared_message_sent'],
        ['prepared_message_failed', { error: 'USER_DECLINED' }],
        ['prepared_message_failed', { error: 'MESSAGE_EXPIRED' }],
        ['prepared_message_failed', { error: 'UNSUPPORTED' }],
      ]
      for (const [index, answer] of answers.entries()) {
        expect(await waitForSent(page, 'web_app_send_prepared_message', index + 1)).toEqual({ id: 'prepared' })
        await fromTelegram(page, ...answer)
      }
      expect(await statuses).toEqual(['shared', 'cancelled', 'failed', 'unsupported'])
    })

    it('says what became of a download', async () => {
      const page = await openInTelegram()
      const statuses = page.evaluate(async () => {
        const { sdk } = window.__miniApp
        return [
          await sdk.downloadFile('https://example.com/a.pdf', 'a.pdf'),
          await sdk.downloadFile('https://example.com/b.pdf', 'b.pdf'),
          // Telegram takes only https.
          await sdk.downloadFile('http://example.com/c.pdf', 'c.pdf'),
        ]
      })
      expect(await waitForSent(page, 'web_app_request_file_download')).toEqual({ url: 'https://example.com/a.pdf', file_name: 'a.pdf' })
      await fromTelegram(page, 'file_download_requested', { status: 'downloading' })
      await waitForSent(page, 'web_app_request_file_download', 2)
      await fromTelegram(page, 'file_download_requested', { status: 'cancelled' })

      expect(await statuses).toEqual(['downloading', 'cancelled', 'failed'])
    })

    it('asks for write access', async () => {
      const page = await openInTelegram()
      const granted = page.evaluate(() => window.__miniApp.sdk.requestWriteAccess())
      await waitForSent(page, 'web_app_request_write_access')
      await fromTelegram(page, 'write_access_requested', { status: 'allowed' })
      expect(await granted).toBe(true)
    })

    interface TelegramRequest {
      name: string
      /** Runs in the page. */
      ask: () => unknown
      event: string
      ignored: unknown
      answer: [event: string, data?: Record<string, unknown>]
      answered: unknown
    }

    // Telegram's script has to stop waiting as well, or it would refuse the next request.
    it.each<TelegramRequest>([
      {
        name: 'a popup',
        ask: () => window.__miniApp.sdk.showPopup({ message: 'Hi' }),
        event: 'web_app_open_popup',
        ignored: null,
        answer: ['popup_closed', { button_id: 'ok' }],
        answered: 'ok',
      },
      {
        name: 'a message to share',
        ask: () => {
          const { sdk } = window.__miniApp
          return sdk.client === 'telegram' && sdk.sharePreparedMessage('prepared')
        },
        event: 'web_app_send_prepared_message',
        ignored: 'failed',
        answer: ['prepared_message_sent'],
        answered: 'shared',
      },
      {
        name: 'a download',
        ask: () => window.__miniApp.sdk.downloadFile('https://example.com/a.pdf', 'a.pdf'),
        event: 'web_app_request_file_download',
        ignored: 'failed',
        answer: ['file_download_requested', { status: 'downloading' }],
        answered: 'downloading',
      },
      {
        name: 'write access',
        ask: () => window.__miniApp.sdk.requestWriteAccess(),
        event: 'web_app_request_write_access',
        ignored: false,
        answer: ['write_access_requested', { status: 'allowed' }],
        answered: true,
      },
    ])('gets over a request the messenger has ignored: $name', async ({ ask, event, ignored, answer, answered }) => {
      const page = await openInTelegram()
      const first = page.evaluate(ask)
      await waitForSent(page, event)
      await page.evaluate(() => {
        const later = Date.now() + 10_000
        Date.now = () => later
      })
      await page.click('body')
      expect(await first).toBe(ignored)

      const next = page.evaluate(ask)
      await waitForSent(page, event, 2)
      await fromTelegram(page, ...answer)
      expect(await next).toBe(answered)
    })

    it('follows the theme, and not the scheme of the system', async () => {
      const page = await openInTelegram()
      expect(await colorScheme(page)).toBe('dark')
      await setSystemColorScheme(page, 'dark')
      await setSystemColorScheme(page, 'light')
      expect(await colorScheme(page)).toBe('dark')

      await fromTelegram(page, 'theme_changed', { theme_params: { bg_color: '#ffffff' } })
      expect(await colorScheme(page)).toBe('light')
    })

    it('does not claim what an old client cannot do', async () => {
      const page = await openInTelegram({ version: '6.0' })
      expect(await page.evaluate(async () => {
        const { sdk } = window.__miniApp
        return {
          haptics: sdk.haptics.supported,
          popup: sdk.showPopup({ message: 'Hi' }),
          share: sdk.canSharePreparedMessage(),
          shared: sdk.client === 'telegram' && await sdk.sharePreparedMessage('prepared'),
          downloaded: await sdk.downloadFile('https://example.com/a.pdf', 'a.pdf'),
          writeAccess: sdk.canRequestWriteAccess(),
        }
      })).toEqual({ haptics: false, popup: null, share: false, shared: 'unsupported', downloaded: 'unsupported', writeAccess: false })
    })

    it('opens links inside or outside', async () => {
      const page = await openInTelegram()
      await page.evaluate(() => {
        const { sdk } = window.__miniApp
        sdk.openInternalLink('https://t.me/support?start=1')
        sdk.openLink('/events/5')
      })
      expect(await sent(page, 'web_app_open_tg_link')).toEqual([{ path_full: '/support?start=1' }])
      expect(await sent(page, 'web_app_open_link')).toEqual([{ url: url('/events/5') }])
    })
  })

  describe('in MAX', () => {
    it('says what became of a share and a download', async () => {
      const page = await openInMax()
      const statuses = page.evaluate(async () => {
        const { sdk } = window.__miniApp
        const mid = `mid.${'0'.repeat(15)}1${'0'.repeat(15)}2`
        const share = () => sdk.client === 'max' ? sdk.sharePreparedMessage({ mid, chatType: 'DIALOG' }) : null
        return [await share(), await share(), await share(), await share(), await sdk.downloadFile('/files/a.pdf', 'a.pdf')]
      })

      const answers = [
        { status: 'shared' },
        { status: 'cancelled' },
        { error: { code: 'client.web_app_max_share.not_supported' } },
        { error: { code: 'client.web_app_max_share.not_found' } },
      ]
      for (const [index, answer] of answers.entries()) {
        const { requestId, ...message } = await waitForSent(page, 'WebAppMaxShare', index + 1)
        expect(message).toEqual({ chatId: '1', messageId: '2' })
        await fromMax(page, 'WebAppMaxShare', { requestId, ...answer })
      }
      const { requestId, ...file } = await waitForSent(page, 'WebAppDownloadFile')
      expect(file).toEqual({ url: url('/files/a.pdf'), file_name: 'a.pdf' })
      await fromMax(page, 'WebAppDownloadFile', { requestId, status: 'downloading' })

      expect(await statuses).toEqual(['shared', 'cancelled', 'unsupported', 'failed', 'downloading'])
    })

    it('follows the scheme of the system: MAX has no theme of its own', async () => {
      const page = await openInMax()
      expect(await colorScheme(page)).toBe('light')
      await setSystemColorScheme(page, 'dark')
      expect(await colorScheme(page)).toBe('dark')
    })

    it('opens links inside or outside', async () => {
      const page = await openInMax()
      await page.evaluate(() => {
        const { sdk } = window.__miniApp
        sdk.openInternalLink('https://max.ru/support')
        sdk.openLink('/events/5')
      })
      expect(await sent(page, 'WebAppOpenMaxLink')).toEqual([{ url: 'https://max.ru/support' }])
      expect(await sent(page, 'WebAppOpenLink')).toEqual([{ url: url('/events/5') }])
    })
  })
})
