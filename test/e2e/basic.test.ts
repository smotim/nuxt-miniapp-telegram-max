import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { $fetch, fetch, setup, startServer, url } from '@nuxt/test-utils/e2e'
import type { NuxtPage } from '@nuxt/test-utils/e2e'
import {
  blockScript,
  createBrowserPage,
  createWebview,
  frameOfMessenger,
  fromTelegram,
  holdScript,
  maxLaunch,
  requestsForScripts,
  sent,
  telegramLaunch,
  telegramVersion,
  text,
  waitForText,
} from './messenger'
import { SCRIPTS } from './scripts'

async function checkServer(page: NuxtPage) {
  await page.click('[data-test="check-server"]')
  await page.waitForFunction(() => document.querySelector('[data-test="server"]')?.textContent?.trim())
  return text(page, 'server')
}

const htmlClass = (page: Pick<NuxtPage, 'evaluate'>) => page.evaluate(() => document.documentElement.className)
const navigations = (page: NuxtPage) => page.evaluate(() => (window as unknown as { __navigations: string[] }).__navigations)

describe('nuxt-miniapp-telegram-max', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/basic', import.meta.url)),
    browser: true,
  })

  describe('the website', () => {
    it('is what the server renders, with the early script and no SDK', async () => {
      const html = await $fetch<string>('/')
      expect(html).toContain('nuxt-miniapp:')
      expect(html).not.toMatch(/<script[^>]+(?:telegram|max)-web-app\.js/)
    })

    it('stays the website without launch parameters and loads no SDK', async () => {
      const page = await createBrowserPage()
      const requests = requestsForScripts(page)
      await page.goto(url('/'), { waitUntil: 'networkidle' })

      expect(await text(page, 'client')).toBe('web')
      expect(requests).toEqual([])
      expect(await htmlClass(page)).not.toContain('mini-app-')
    })

    it('does not take launch parameters from a link opened in a browser', async () => {
      const page = await createBrowserPage()
      const requests = requestsForScripts(page)
      await page.goto(telegramLaunch({ user: 'Mallory', startParam: 'lecture_42' }), { waitUntil: 'networkidle' })

      expect(await text(page, 'client')).toBe('web')
      expect(await text(page, 'user')).toBe('')
      expect(await text(page, 'start-param')).toBe('')
      expect(requests).toEqual([])
      expect(await htmlClass(page)).not.toContain('mini-app-')
      expect(new URL(page.url()).hash).toBe('')
      // Nor does the tab remember them.
      await page.reload({ waitUntil: 'networkidle' })
      expect(await text(page, 'client')).toBe('web')
    })
  })

  describe('a launch', () => {
    it('starts in Telegram: user, start parameter, theme, ready', async () => {
      const page = await createWebview('telegram')
      const requests = requestsForScripts(page)
      await page.goto(telegramLaunch({ startParam: 'lecture_42' }), { waitUntil: 'networkidle' })

      expect(await text(page, 'client')).toBe('telegram')
      expect(await text(page, 'user')).toBe('Ann')
      expect(await text(page, 'start-param')).toBe('lecture_42')
      expect(await htmlClass(page)).toContain('mini-app-telegram')
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-color-scheme'))).toBe('dark')
      expect(await sent(page, 'web_app_ready')).toHaveLength(1)
      expect(requests).toEqual([SCRIPTS.telegram])
    })

    it('starts in MAX', async () => {
      const page = await createWebview('max')
      const requests = requestsForScripts(page)
      await page.goto(maxLaunch({ startParam: 'venue_7' }), { waitUntil: 'networkidle' })

      expect(await text(page, 'client')).toBe('max')
      expect(await text(page, 'user')).toBe('Max')
      expect(await text(page, 'start-param')).toBe('venue_7')
      expect(await htmlClass(page)).toContain('mini-app-max')
      expect(await sent(page, 'WebAppReady')).toHaveLength(1)
      expect(requests).toEqual([SCRIPTS.max])
      expect(await checkServer(page)).toBe('max:Max')
    })

    it('starts in the web version of a messenger, in its frame', async () => {
      const { frame, received } = await frameOfMessenger(telegramLaunch())
      expect(await text(frame, 'client')).toBe('telegram')
      expect(await text(frame, 'user')).toBe('Ann')
      expect(await received()).toContain('web_app_ready')
    })

    it('never shows init data to the router and the app', async () => {
      const page = await createWebview('telegram')
      await page.goto(telegramLaunch({ path: '/?tab=1', fragment: 'about' }), { waitUntil: 'networkidle' })

      // One navigation, not a second one that cleans up after the first.
      expect(await navigations(page)).toEqual(['/?tab=1#about'])
      expect(await text(page, 'first-route')).toBe('/?tab=1#about')
      expect(await text(page, 'route')).toBe('/?tab=1#about')
      expect(new URL(page.url()).hash).toBe('#about')
    })

    it('does not cancel a navigation the app starts at once', async () => {
      const page = await createWebview('telegram')
      await page.goto(telegramLaunch({ path: '/?next=/events/5' }), { waitUntil: 'networkidle' })

      expect(new URL(page.url()).pathname).toBe('/events/5')
      expect(await text(page, 'event')).toBe('5')
    })

    it('survives a reload deep inside the app, without acting on the start parameter again', async () => {
      const page = await createWebview('telegram')
      await page.goto(telegramLaunch({ path: '/events/5', startParam: 'lecture_42' }), { waitUntil: 'networkidle' })
      await page.evaluate(() => {
        window.location.assign('/')
      })
      await page.waitForSelector('[data-test="user"]')

      expect(await text(page, 'client')).toBe('telegram')
      expect(await text(page, 'user')).toBe('Ann')
      expect(await text(page, 'start-param')).toBe('')
    })

    it('starts over when the messenger opens another launch in the same page', async () => {
      const page = await createWebview('telegram')
      await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })
      const next = new URL(telegramLaunch({ user: 'Boris', startParam: 'lecture_43' })).hash
      await page.evaluate((hash) => {
        window.location.hash = hash
      }, next)
      await waitForText(page, 'user', 'Boris')

      expect(await text(page, 'start-param')).toBe('lecture_43')
      expect(new URL(page.url()).hash).toBe('')
    })

    it('starts where site data is blocked, and survives a reload', async () => {
      const page = await createWebview('telegram')
      await page.addInitScript(() => {
        for (const storage of ['sessionStorage', 'localStorage']) {
          Object.defineProperty(window, storage, { get() {
            throw new DOMException('Access is denied', 'SecurityError')
          } })
        }
      })
      await page.goto(telegramLaunch({ startParam: 'lecture_42' }), { waitUntil: 'networkidle' })
      expect(await text(page, 'client')).toBe('telegram')
      expect(await text(page, 'start-param')).toBe('lecture_42')
      expect(await htmlClass(page)).toContain('mini-app-telegram')

      // On another page of the app too: the history entry is a new one.
      await page.click('[data-test="to-event"]')
      await page.waitForSelector('[data-test="event"]')
      await page.reload({ waitUntil: 'networkidle' })
      expect(await text(page, 'client')).toBe('telegram')
      expect(await telegramVersion(page)).toBe('9.1')

      await page.click('[data-test="to-home"]')
      await page.waitForSelector('[data-test="user"]')
      expect(await text(page, 'user')).toBe('Ann')
      expect(await text(page, 'start-param')).toBe('')
    })
  })

  describe('with cleanLaunchHash off', () => {
    beforeEach(() => startServer({ env: { NUXT_PUBLIC_MINI_APPS_CLEAN_LAUNCH_HASH: 'false' } }))
    afterEach(() => startServer())

    it('reloads with whole init data, though the router has rewritten the address', async () => {
      const page = await createWebview('telegram')
      await page.goto(telegramLaunch({ startParam: 'lecture_42' }), { waitUntil: 'networkidle' })
      expect(new URL(page.url()).hash).toContain('tgWebAppData=')
      await page.reload({ waitUntil: 'networkidle' })

      expect(await text(page, 'user')).toBe('Ann')
      expect(await text(page, 'start-param')).toBe('')
      const fromSdk = await page.evaluate(() => (window as unknown as { Telegram: { WebApp: { initData: string } } }).Telegram.WebApp.initData)
      expect(fromSdk).toContain('&hash=')
    })
  })

  describe('the server', () => {
    it('checks the signature of a request', async () => {
      const page = await createWebview('telegram')
      await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })
      expect(await checkServer(page)).toBe('telegram:Ann')

      const forged = await fetch('/api/me', { headers: { 'X-Telegram-Init-Data': 'auth_date=1&user=%7B%7D&hash=00' } })
      expect(forged.status).toBe(401)
      expect((await fetch('/api/me')).status).toBe(401)
    })
  })

  describe('the SDK', () => {
    it('gives the back button to a modal and takes it back', async () => {
      const page = await createWebview('telegram')
      await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })
      await page.click('[data-test="open-modal"]')
      await page.waitForSelector('[data-test="modal"]')

      await fromTelegram(page, 'back_button_pressed')
      await page.waitForSelector('[data-test="modal"]', { state: 'detached' })

      expect(await sent(page, 'web_app_setup_back_button')).toEqual([{ is_visible: true }, { is_visible: false }])
    })

    it('may not load: the app goes on as the website, with init data and the start parameter', async () => {
      const page = await createWebview('telegram')
      await blockScript(page, 'telegram')
      await page.goto(telegramLaunch({ startParam: 'lecture_42' }), { waitUntil: 'networkidle' })

      expect(await text(page, 'client')).toBe('telegram')
      expect(await text(page, 'sdk-missing')).toBe('true')
      expect(await text(page, 'start-param')).toBe('lecture_42')
      expect(new URL(page.url()).hash).toBe('')
      expect(await checkServer(page)).toBe('telegram:Ann')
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
      expect(await sent(page, 'web_app_setup_back_button')).toEqual([{ is_visible: true }, { is_visible: false }])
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

    it('knows the launch after a reload, though it did not load before it', async () => {
      const page = await createWebview('telegram')
      const restoreNetwork = await blockScript(page, 'telegram')
      await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })
      restoreNetwork()
      await page.reload({ waitUntil: 'networkidle' })

      expect(await text(page, 'sdk-missing')).toBe('false')
      expect(await telegramVersion(page)).toBe('9.1')
    })

    it('does not run twice when the app has its own tag for the script', async () => {
      const page = await createWebview('telegram')
      const letThrough = await holdScript(page, 'telegram')
      await page.goto(telegramLaunch({ path: '/own-script' }), { waitUntil: 'domcontentloaded' })
      // The plugin is at work by now, and waits for that tag.
      await page.waitForFunction(() => document.documentElement.classList.contains('mini-app-telegram'))
      letThrough()
      await waitForText(page, 'sdk-missing', 'false')

      expect(await page.locator('script[src$="telegram-web-app.js"]').count()).toBe(1)
      expect(await telegramVersion(page)).toBe('9.1')
    })
  })
})
