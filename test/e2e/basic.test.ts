import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { $fetch, fetch, setup, url } from '@nuxt/test-utils/e2e'
import type { NuxtPage } from '@nuxt/test-utils/e2e'
import { createBrowserPage, createWebview, fromTelegram, maxLaunch, sent, telegramLaunch } from './messenger'
import { SCRIPTS } from './scripts'

async function text(page: NuxtPage, test: string) {
  return (await page.locator(`[data-test="${test}"]`).textContent())?.trim()
}

async function checkServer(page: NuxtPage) {
  await page.click('[data-test="check-server"]')
  await page.waitForFunction(() => document.querySelector('[data-test="server"]')?.textContent?.trim())
  return text(page, 'server')
}

describe('nuxt-miniapp-telegram-max', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/basic', import.meta.url)),
    browser: true,
  })

  it('renders the website on the server, with the early script and no SDK', async () => {
    const html = await $fetch<string>('/')
    expect(html).toContain('nuxt-miniapp:')
    expect(html).not.toMatch(/<script[^>]+(?:telegram|max)-web-app\.js/)
  })

  it('stays the website without launch parameters and loads no SDK', async () => {
    const page = await createBrowserPage()
    const requests: string[] = []
    page.on('request', request => requests.push(request.url()))
    await page.goto(url('/'), { waitUntil: 'networkidle' })

    expect(await text(page, 'client')).toBe('web')
    expect(requests.filter(request => (Object.values(SCRIPTS) as string[]).includes(request))).toEqual([])
    expect(await page.evaluate(() => document.documentElement.className)).not.toContain('mini-app-')
  })

  it('starts in Telegram: user, start parameter, theme, ready, a clean address', async () => {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch({ startParam: 'lecture_42' }), { waitUntil: 'networkidle' })

    expect(await text(page, 'client')).toBe('telegram')
    expect(await text(page, 'user')).toBe('Ann')
    expect(await text(page, 'start-param')).toBe('lecture_42')
    expect(await page.evaluate(() => document.documentElement.classList.contains('mini-app-telegram'))).toBe(true)
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-color-scheme'))).toBe('dark')
    expect(await sent(page, 'web_app_ready')).toHaveLength(1)
    // Gone from the route too, not only from the address bar: analytics read the route.
    await page.waitForFunction(() => document.querySelector('[data-test="route"]')?.textContent?.trim() === '/')
    expect(new URL(page.url()).hash).toBe('')
  })

  it('stays Telegram after a reload, without acting on the start parameter again', async () => {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch({ startParam: 'lecture_42' }), { waitUntil: 'networkidle' })
    await page.reload({ waitUntil: 'networkidle' })

    expect(await text(page, 'client')).toBe('telegram')
    expect(await text(page, 'user')).toBe('Ann')
    expect(await text(page, 'start-param')).toBe('')
  })

  it('signs requests, and the server checks the signature', async () => {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })
    expect(await checkServer(page)).toBe('telegram:Ann')

    const forged = await fetch('/api/me', { headers: { 'X-Telegram-Init-Data': 'auth_date=1&user=%7B%7D&hash=00' } })
    expect(forged.status).toBe(401)
    expect((await fetch('/api/me')).status).toBe(401)
  })

  it('gives the back button to a modal and takes it back', async () => {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })
    await page.click('[data-test="open-modal"]')
    await page.waitForSelector('[data-test="modal"]')

    await fromTelegram(page, 'back_button_pressed')
    await page.waitForSelector('[data-test="modal"]', { state: 'detached' })

    expect(await sent(page, 'web_app_setup_back_button')).toEqual([{ is_visible: true }, { is_visible: false }])
  })

  it('starts in MAX', async () => {
    const page = await createWebview('max')
    await page.goto(maxLaunch({ startParam: 'venue_7' }), { waitUntil: 'networkidle' })

    expect(await text(page, 'client')).toBe('max')
    expect(await text(page, 'user')).toBe('Max')
    expect(await text(page, 'start-param')).toBe('venue_7')
    expect(await sent(page, 'WebAppReady')).toHaveLength(1)
    expect(await checkServer(page)).toBe('max:Max')
  })

  it('goes on as the website when the SDK does not load, keeping init data and the start parameter', async () => {
    const page = await createWebview('telegram')
    await page.route(SCRIPTS.telegram, route => route.abort())
    await page.goto(telegramLaunch({ startParam: 'lecture_42' }), { waitUntil: 'networkidle' })

    expect(await text(page, 'client')).toBe('telegram')
    expect(await text(page, 'sdk-missing')).toBe('true')
    expect(await text(page, 'start-param')).toBe('lecture_42')
    expect(new URL(page.url()).hash).toBe('')
    expect(await checkServer(page)).toBe('telegram:Ann')
  })
})
