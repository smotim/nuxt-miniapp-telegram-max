import startRoute from '#miniapp-start-route'

/** The start parameter in the query of the address: as Telegram calls it, and as MAX does. */
const QUERY_NAMES = ['tgWebAppStartParam', 'WebAppStartParam']

/** Any origin will do: the addresses here belong to the site itself. */
const SITE = 'http://localhost'

/** Takes the start parameter out of the query, for it to work once. */
export function takeStartParam(query: URLSearchParams): string | null {
  const startParam = QUERY_NAMES.map(name => query.get(name)).find(Boolean) ?? null
  QUERY_NAMES.forEach(name => query.delete(name))
  return startParam
}

/**
 * The page the app's `startRoute` gives for a start parameter, together with
 * the rest of the query the app was opened with. Null when it gives none.
 *
 * Anyone can make a link with any parameter, so whatever comes of it stays on
 * this site, and a parameter the function chokes on is one without a page.
 */
export function findStartPage(startParam: string, query = new URLSearchParams()): URL | null {
  try {
    const route = startRoute(startParam)
    if (!route) return null

    const page = new URL(route, SITE)
    // In a redirect `//host` is another site, and so is what `/..//host` comes to.
    if (page.origin !== SITE || page.pathname.startsWith('//')) return null

    const own = new Set(page.searchParams.keys())
    query.forEach((value, name) => {
      if (!own.has(name)) page.searchParams.append(name, value)
    })
    return page
  }
  catch (error) {
    if (import.meta.dev) console.warn(`[nuxt-miniapp-telegram-max] startRoute failed on "${startParam}":`, error)
    return null
  }
}
