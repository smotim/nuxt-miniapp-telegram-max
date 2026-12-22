import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { $fetch, fetch, setup, startServer, url } from '@nuxt/test-utils/e2e'
import type { NuxtPage } from '@nuxt/test-utils/e2e'
import {
  atStart,
  colorScheme,
  createBrowserPage,
  createWebview,
  frameOfMessenger,
  MAX_TOKEN,
  maxLaunch,
  requestsForScripts,
  sent,
  TELEGRAM_TOKEN,
  telegramLaunch,
  telegramVersion,
  text,
  waitForText,
} from './messenger'
import { signInitData, userFields } from '../signInitData'
import { SCRIPTS } from './scripts'

async function checkServer(page: NuxtPage) {
  await page.click('[data-test="check-server"]')
  await page.waitForFunction(() => document.querySelector('[data-test="server"]')?.textContent?.trim())
  return text(page, 'server')
}

async function refusal(headers: Record<string, string>, path = '/api/me') {
  const response = await fetch(path, { headers })
  return { status: response.status, reason: (await response.json()).data?.reason }
}

const htmlClass = (page: Pick<NuxtPage, 'evaluate'>) => page.evaluate(() => document.documentElement.className)
const navigations = (page: NuxtPage) => page.evaluate(() => (window as unknown as { __navigations: string[] }).__navigations)

/** Runs in the page. */
function blockSiteData() {
  for (const storage of ['sessionStorage', 'localStorage']) {
    Object.defineProperty(window, storage, { get() {
      throw new DOMException('Access is denied', 'SecurityError')
    } })
  }
}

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
      expect(await atStart(page)).toEqual(['', 'light'])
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

    // Links from chats open there, and it gives every page the bridge of a mini app.
    it('does not take them in the browser of Telegram either', async () => {
      const page = await createWebview('telegram')
      await page.addInitScript(() => {
        Object.assign((window as unknown as { TelegramWebviewProxy: object }).TelegramWebviewProxy, { resolveShare() {} })
      })
      const requests = requestsForScripts(page)
      await page.goto(telegramLaunch({ user: 'Mallory' }), { waitUntil: 'networkidle' })

      expect(await text(page, 'client')).toBe('web')
      expect(await text(page, 'user')).toBe('')
      expect(requests).toEqual([])
      expect(await htmlClass(page)).not.toContain('mini-app-')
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
      // The first scripts of the app find it there already. The theme is not known yet: only Telegram's script has it.
      expect(await atStart(page)).toEqual(['mini-app-telegram', 'light'])
      expect(await htmlClass(page)).toContain('mini-app-telegram')
      expect(await colorScheme(page)).toBe('dark')
      expect(await sent(page, 'web_app_ready')).toHaveLength(1)
      expect(requests).toEqual([SCRIPTS.telegram])

      // The next launch starts with the theme of this one.
      await page.reload({ waitUntil: 'networkidle' })
      expect(await atStart(page)).toEqual(['mini-app-telegram', 'dark'])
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
      await page.addInitScript(blockSiteData)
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

    // Nuxt then makes no navigation of its own; before 4.5 it went back to the page of the address.
    it('survives a reload there after a plugin of the app has gone to a page', async () => {
      const page = await createWebview('telegram')
      await page.addInitScript(blockSiteData)
      await page.goto(telegramLaunch({ path: '/?redirect=/events/5' }), { waitUntil: 'networkidle' })
      expect(await navigations(page)).toContain('/events/5')

      await page.reload({ waitUntil: 'networkidle' })
      expect(await text(page, 'client')).toBe('telegram')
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

      expect(await refusal({ 'X-Telegram-Init-Data': 'auth_date=1&user=%7B%7D&hash=00' })).toEqual({ status: 401, reason: 'signature' })
      expect(await refusal({})).toEqual({ status: 401, reason: 'missing' })
    })

    it('takes init data of an hour ago, but not where the route is stricter', async () => {
      const hourAgo = String(Math.floor(Date.now() / 1000) - 3600)
      const headers = { 'X-Telegram-Init-Data': signInitData(userFields({ id: 1, first_name: 'Ann' }, { auth_date: hourAgo }), TELEGRAM_TOKEN) }
      expect((await fetch('/api/me', { headers })).status).toBe(200)
      expect(await refusal(headers, '/api/fresh')).toEqual({ status: 401, reason: 'expired' })
    })

    describe('of an app in Telegram only', () => {
      beforeEach(() => startServer({ env: { NUXT_MINI_APPS_MAX_BOT_TOKEN: '' } }))
      afterEach(() => startServer())

      it('refuses MAX: the header may come from anyone', async () => {
        const initData = signInitData(userFields({ id: 2, first_name: 'Max' }), MAX_TOKEN)
        expect(await refusal({ 'X-Max-Init-Data': initData })).toEqual({ status: 401, reason: 'unconfigured' })
      })
    })

    describe('with one header name for both messengers', () => {
      const oneName = { NUXT_PUBLIC_MINI_APPS_INIT_DATA_HEADERS_MAX: 'x-telegram-init-data' }
      const header = (token: string, fields = {}) => ({ 'X-Telegram-Init-Data': signInitData(userFields({ id: 1, first_name: 'Ann' }, fields), token) })
      afterEach(() => startServer())

      it('tells them apart by the signature', async () => {
        await startServer({ env: oneName })
        expect(await $fetch('/api/me', { headers: header(TELEGRAM_TOKEN) })).toMatchObject({ client: 'telegram' })
        expect(await $fetch('/api/me', { headers: header(MAX_TOKEN) })).toMatchObject({ client: 'max' })
        expect(await refusal(header('3:somebody'))).toEqual({ status: 401, reason: 'signature' })
        for (const token of [TELEGRAM_TOKEN, MAX_TOKEN]) {
          expect(await refusal(header(token, { auth_date: '1' }))).toEqual({ status: 401, reason: 'expired' })
        }
      })

      it('does with the token of one messenger', async () => {
        await startServer({ env: { ...oneName, NUXT_MINI_APPS_TELEGRAM_BOT_TOKEN: '' } })
        expect(await $fetch('/api/me', { headers: header(MAX_TOKEN) })).toMatchObject({ client: 'max' })
        expect(await refusal(header(TELEGRAM_TOKEN))).toEqual({ status: 401, reason: 'signature' })
      })
    })
  })
})
