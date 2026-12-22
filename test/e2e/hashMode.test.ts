import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { setup } from '@nuxt/test-utils/e2e'
import { createWebview, telegramLaunch, text } from './messenger'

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
})
