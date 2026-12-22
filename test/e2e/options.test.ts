import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { $fetch, fetch, setup, url } from '@nuxt/test-utils/e2e'
import type { NuxtPage } from '@nuxt/test-utils/e2e'
import { atStart, createWebview, sent, startParamTo, TELEGRAM_TOKEN, telegramLaunch, text, waitForSent, waitForText } from './messenger'
import { signInitData, userFields } from '../signInitData'

/** The options the other tests leave as they are, and the app in a folder with the name of one of its pages. */
describe('an app with options of its own', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/basic', import.meta.url)),
    browser: true,
    nuxtConfig: {
      app: { baseURL: '/events/' },
      miniApps: {
        earlyDetect: false,
        autoReady: false,
        expand: true,
        verticalSwipes: false,
        initDataHeaders: { telegram: 'X-Init-Data' },
      },
    },
  })

  async function openInTelegram(startParam?: string): Promise<NuxtPage> {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch({ path: '/events/', startParam }), { waitUntil: 'networkidle' })
    return page
  }

  it('does without the inline script', async () => {
    expect(await $fetch<string>('/events/')).not.toContain('nuxt-miniapp:')

    const page = await openInTelegram()
    expect(await atStart(page)).toEqual(['', undefined])
    expect(await page.evaluate(() => [document.documentElement.className, document.documentElement.dataset.colorScheme])).toEqual(['mini-app-telegram', 'dark'])
  })

  it('opens at full height, without swipes, and says itself when it is ready', async () => {
    const page = await openInTelegram()
    expect(await sent(page, 'web_app_expand')).toHaveLength(1)
    expect(await sent(page, 'web_app_setup_swipe_behavior')).toEqual([{ allow_vertical_swipe: false }])
    expect(await sent(page, 'web_app_ready')).toEqual([])

    await page.evaluate(() => window.__miniApp.ready())
    await waitForSent(page, 'web_app_ready')
  })

  it('sends init data in a header of its own, and the server reads that one', async () => {
    const page = await openInTelegram()
    await page.click('[data-test="check-server"]')
    await waitForText(page, 'server', 'telegram:Ann')

    const initData = signInitData(userFields({ id: 1, first_name: 'Ann' }), TELEGRAM_TOKEN)
    expect((await fetch('/events/api/me', { headers: { 'X-Telegram-Init-Data': initData } })).status).toBe(401)
  })

  it('opens the page of the start parameter inside its folder', async () => {
    const page = await openInTelegram(startParamTo('/events/5?tab=map#details'))
    expect(page.url()).toBe(url('/events/events/5?tab=map#details'))
    expect(await text(page, 'event')).toBe('5')
    expect(await text(page, 'client')).toBe('telegram')
  })
})
