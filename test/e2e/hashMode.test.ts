import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { setup, url } from '@nuxt/test-utils/e2e'
import { createWebview, maxLaunch, telegramLaunch, text } from './messenger'

/** The route itself lives in the hash here, where the messenger puts its launch parameters. */
describe('an app with the router in hash mode', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../fixtures/basic', import.meta.url)),
    browser: true,
    nuxtConfig: {
      ssr: false,
      router: { options: { hashMode: true } },
    },
  })

  it('opens the home page, not a page named after the launch parameters', async () => {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch(), { waitUntil: 'networkidle' })

    expect(await text(page, 'client')).toBe('telegram')
    expect(await text(page, 'route')).toBe('/')
  })

  it('opens the page of the link', async () => {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch({ fragment: '/events/5' }), { waitUntil: 'networkidle' })

    expect(await text(page, 'client')).toBe('telegram')
    expect(await text(page, 'event')).toBe('5')
  })

  describe('in MAX, which is said to put the start parameter and a second # after the route', () => {
    const inHash = (launch: string) => launch.replace(url('/'), url('/#/'))

    it('opens the page of the link', async () => {
      const page = await createWebview('max')
      await page.goto(inHash(maxLaunch({ path: '/events/5', startParam: 'ref_17' })), { waitUntil: 'networkidle' })

      expect(await text(page, 'client')).toBe('max')
      expect(await text(page, 'event')).toBe('5')
      expect(new URL(page.url()).hash).toBe('#/events/5')
    })

    it('opens the page of the start parameter, and only once', async () => {
      const page = await createWebview('max')
      await page.goto(inHash(maxLaunch({ startParam: 'event_5' })), { waitUntil: 'networkidle' })
      expect(await text(page, 'client')).toBe('max')
      expect(page.url()).toBe(url('/#/events/5'))

      await page.click('[data-test="to-home"]')
      await page.waitForSelector('[data-test="user"]')
      await page.reload({ waitUntil: 'networkidle' })
      expect(await text(page, 'route')).toBe('/')
    })
  })

  it('opens the page of the start parameter, and only once', async () => {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch({ path: '/?tenant=acme', startParam: 'event_5' }), { waitUntil: 'networkidle' })

    expect(await text(page, 'client')).toBe('telegram')
    expect(await text(page, 'event')).toBe('5')
    expect(page.url()).toBe(url('/?tenant=acme#/events/5'))

    await page.click('[data-test="to-home"]')
    await page.waitForSelector('[data-test="user"]')
    await page.reload({ waitUntil: 'networkidle' })
    expect(await text(page, 'route')).toBe('/')
  })
})
