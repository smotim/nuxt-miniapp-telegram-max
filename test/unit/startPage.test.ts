import { describe, expect, it } from 'vitest'
import { findStartPage, takeStartParam } from '../../src/runtime/shared/startPage'

/** `to_…` in the fixture's function gives back whatever path the link carries. */
const to = (route: string) => `to_${btoa(route).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`

function address(startParam: string, search = ''): string | null {
  const page = findStartPage(startParam, new URLSearchParams(search))
  return page && page.pathname + page.search + page.hash
}

describe('takeStartParam', () => {
  it.each([
    ['tgWebAppStartParam=event_5&utm_source=x', 'event_5', 'utm_source=x'],
    ['utm_source=x&WebAppStartParam=event_5', 'event_5', 'utm_source=x'],
    ['utm_source=x', null, 'utm_source=x'],
    ['tgWebAppStartParam=', null, ''],
  ])('takes it out of the query: %s', (search, startParam, rest) => {
    const query = new URLSearchParams(search)
    expect(takeStartParam(query)).toBe(startParam)
    expect(query.toString()).toBe(rest)
  })
})

describe('findStartPage', () => {
  it('is the page of the function of the app, or none', () => {
    expect(address('event_5')).toBe('/events/5')
    expect(address(to('/events/5?tab=map#details'))).toBe('/events/5?tab=map#details')
    expect(address(to('events/5'))).toBe('/events/5')
    expect(address('ref_17')).toBeNull()
  })

  it('keeps the rest of the query; the page has the last word', () => {
    expect(address('event_5', 'tenant=acme&tag=a&tag=b')).toBe('/events/5?tenant=acme&tag=a&tag=b')
    expect(address(to('/events/5?tab=map'), 'tab=list&tenant=acme')).toBe('/events/5?tab=map&tenant=acme')
  })

  it.each([
    'https://evil.example/',
    '//evil.example/',
    '/\\evil.example/',
    '/..//evil.example/',
    '/a/../..//evil.example/',
    '\t//evil.example/',
    'javascript:alert(1)',
    'http://localhost:1/',
    'http://[',
  ])('never leaves the site: %s', (route) => {
    expect(address(to(route))).toBeNull()
  })

  it('takes a parameter the function chokes on for one without a page', () => {
    expect(address('to_%%%')).toBeNull()
  })
})
