import { joinURL, withoutBase } from 'ufo'
import type { NuxtApp } from '#app'
import { hashMode } from '#build/router.options.mjs'
import { findStartPage } from '../shared/startPage'

export interface Start {
  param: string
  /** The rest of the query the app was opened with. */
  query: URLSearchParams
  /** Whether the parameter is still in the address: the server takes it out when it redirects. */
  pending: boolean
}

/**
 * Opens the app at the page of its start parameter. A server has done it by
 * now, all but the anchor (`server/middleware/startPage.ts`). It is up to the
 * browser in an app without a server, and on a prerendered or cached page.
 */
export function openStartPage(nuxtApp: NuxtApp, { param, query, pending }: Start, baseURL: string): void {
  // In hash mode the query is the site's, not the route's.
  const page = findStartPage(param, hashMode ? undefined : query)
  if (!page) return

  const { pathname } = window.location
  const isAnchorLeft = !!page.hash && page.pathname === withoutBase(pathname, baseURL)
  if (!pending && !isAnchorLeft) return

  const route = page.pathname + page.search + page.hash
  // The page from the server is on the screen, and the app may leave it only when it is hydrated.
  if (nuxtApp.payload.serverRendered) {
    // By then Nuxt has a handler too, which goes to the query of a prerendered page. The last one wins.
    nuxtApp.hooks.hookOnce('app:beforeMount', () => {
      nuxtApp.hooks.hookOnce('app:suspense:resolve', () => void nuxtApp.$router.replace(route))
    })
    return
  }

  // Nothing is drawn yet: the router starts from the right address.
  const rest = query.toString()
  const address = hashMode ? `${pathname}${rest && `?${rest}`}#${route}` : joinURL(baseURL, route)
  window.history.replaceState(window.history.state, '', address)
}
