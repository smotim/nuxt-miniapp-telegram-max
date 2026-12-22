import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { $fetch, fetch, setup, url } from '@nuxt/test-utils/e2e'
import type { NuxtPage } from '@nuxt/test-utils/e2e'
import { createWebview, maxLaunch, startParamTo, telegramLaunch, text } from './messenger'

const rootDir = fileURLToPath(new URL('../fixtures/basic', import.meta.url))

/** What the page complained about; a hydration mismatch is an error in the console. */
function complaints(page: NuxtPage): string[] {
  const messages: string[] = []
  page.on('console', message => ['error', 'warning'].includes(message.type()) && messages.push(message.text()))
  page.on('pageerror', error => messages.push(error.message))
  return messages
}

const navigations = (page: NuxtPage) => page.evaluate(() => (window as unknown as { __navigations: string[] }).__navigations)

function address(page: NuxtPage): string {
  const { pathname, search, hash } = new URL(page.url())
  return pathname + search + hash
}

/** What the server answers when a browser asks for a page there. */
async function open(path: string, init?: RequestInit) {
  const response = await fetch(path, { redirect: 'manual', headers: { accept: 'text/html,*/*;q=0.8' }, ...init })
  return { status: response.status, location: response.headers.get('location'), cache: response.headers.get('cache-control') }
}

describe('startRoute in an app with a server', async () => {
  await setup({ rootDir, browser: true })

  it('redirects before anything is rendered', async () => {
    expect(await open('/?tgWebAppStartParam=event_5')).toEqual({ status: 302, location: '/events/5', cache: 'no-store' })
    expect(await open('/?utm_source=x&WebAppStartParam=event_5')).toMatchObject({ status: 302, location: '/events/5?utm_source=x' })
    // An anchor would push the launch out of the address.
    expect(await open(`/?tgWebAppStartParam=${startParamTo('/events/5?tab=map#details')}`)).toMatchObject({ location: '/events/5?tab=map' })
    // A CDN may keep the header to itself.
    expect(await open('/?tgWebAppStartParam=event_5', { headers: { accept: '' } })).toMatchObject({ location: '/events/5' })
  })

  it('opens the page as usual where the parameter leads nowhere', async () => {
    expect((await open('/')).status).toBe(200)
    expect((await open('/?tgWebAppStartParam=ref_17')).status).toBe(200)
    expect((await open('/?tgWebAppStartParam=to_%25')).status).toBe(200)
    expect((await open(`/?tgWebAppStartParam=${startParamTo('//evil.example/')}`)).status).toBe(200)
    expect((await open('/?tgWebAppStartParam=event_5', { method: 'POST' })).status).toBe(200)
  })

  it('does not redirect the requests of the app, which may pass the query of the page on', async () => {
    expect((await fetch('/api/me?tgWebAppStartParam=event_5', { redirect: 'manual' })).status).toBe(401)
  })

  it.each([
    ['telegram' as const, telegramLaunch, 'Ann'],
    ['max' as const, maxLaunch, 'Max'],
  ])('starts at the page of the link, and only once: %s', async (client, launch, user) => {
    const page = await createWebview(client)
    const heard = complaints(page)
    await page.goto(launch({ startParam: 'event_5' }), { waitUntil: 'networkidle' })

    expect(address(page)).toBe('/events/5')
    expect(await text(page, 'client')).toBe(client)
    expect(await navigations(page)).toEqual(['/events/5'])

    // The home page is not locked behind the link, before a reload and after it.
    await page.click('[data-test="to-home"]')
    await page.waitForSelector('[data-test="user"]')
    expect(await text(page, 'user')).toBe(user)
    expect(await text(page, 'start-param')).toBe('event_5')
    await page.reload({ waitUntil: 'networkidle' })
    expect(address(page)).toBe('/')
    expect(await text(page, 'client')).toBe(client)
    expect(heard).toEqual([])
  })

  it('adds the anchor the server could not', async () => {
    const page = await createWebview('telegram')
    const heard = complaints(page)
    await page.goto(telegramLaunch({ startParam: startParamTo('/events/5#details') }), { waitUntil: 'networkidle' })

    expect(address(page)).toBe('/events/5#details')
    expect(await text(page, 'client')).toBe('telegram')
    await page.waitForFunction(() => window.scrollY > 0)
    expect(heard).toEqual([])
  })

  it('leaves a prerendered page once it is hydrated', async () => {
    const page = await createWebview('telegram')
    const heard = complaints(page)
    await page.goto(telegramLaunch({ path: '/landing?utm_source=x', startParam: 'event_5' }), { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-test="event"]')

    expect(address(page)).toBe('/events/5?utm_source=x')
    expect(await text(page, 'query')).toBe('utm_source=x')
    expect(await text(page, 'client')).toBe('telegram')
    await page.reload({ waitUntil: 'networkidle' })
    expect(address(page)).toBe('/events/5?utm_source=x')
    expect(heard).toEqual([])
  })

  it('leaves a page a CDN has cached for any query', async () => {
    const page = await createWebview('telegram')
    const heard = complaints(page)
    const cached = await $fetch<string>('/')
    await page.route(address => address.searchParams.has('tgWebAppStartParam'), route => route.fulfill({ body: cached, contentType: 'text/html' }))
    await page.goto(telegramLaunch({ startParam: 'event_5' }), { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-test="event"]')

    expect(address(page)).toBe('/events/5')
    expect(await text(page, 'client')).toBe('telegram')
    expect(heard).toEqual([])
  })

  it('leaves the parameter to the app where it gives no page', async () => {
    const page = await createWebview('telegram')
    await page.goto(telegramLaunch({ startParam: 'ref_17' }), { waitUntil: 'networkidle' })

    expect(new URL(page.url()).pathname).toBe('/')
    expect(await text(page, 'start-param')).toBe('ref_17')
  })
})

/** Files on a host that knows nothing of the app, in a folder with the name of a page: the two must not be mixed up. */
describe('startRoute in an app without a server', async () => {
  await setup({
    rootDir,
    browser: true,
    nuxtConfig: {
      ssr: false,
      app: { baseURL: '/events/' },
    },
  })

  it('does not count on one', async () => {
    expect((await open('/events/?tgWebAppStartParam=event_5')).status).toBe(200)
  })

  it.each([
    ['telegram' as const, telegramLaunch],
    ['max' as const, maxLaunch],
  ])('starts the router at the page of the link: %s', async (client, launch) => {
    const page = await createWebview(client)
    const heard = complaints(page)
    await page.goto(launch({ path: '/events/?tenant=acme', startParam: startParamTo('/events/5?tab=map#details') }), { waitUntil: 'networkidle' })

    expect(page.url()).toBe(url('/events/events/5?tab=map&tenant=acme#details'))
    expect(await text(page, 'client')).toBe(client)
    expect(await text(page, 'query')).toBe('tab=map&tenant=acme')
    // The home page was never there, not even for the middleware.
    expect(await navigations(page)).toEqual(['/events/5?tab=map&tenant=acme#details'])

    await page.click('[data-test="to-home"]')
    await page.waitForSelector('[data-test="user"]')
    await page.reload({ waitUntil: 'networkidle' })
    expect(page.url()).toBe(url('/events/'))
    expect(heard).toEqual([])
  })
})
