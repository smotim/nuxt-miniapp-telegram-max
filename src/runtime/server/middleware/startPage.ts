import { defineEventHandler, sendRedirect, setResponseHeader } from 'h3'
import { joinURL } from 'ufo'
import { useRuntimeConfig } from '#imports'
import { findStartPage, takeStartParam } from '../../shared/startPage'

/**
 * Sends a launch with a start parameter to its page before anything is
 * rendered. The launch comes along: a browser carries the fragment of the
 * address over to a redirect that has none. For the same reason an anchor of
 * the page is left out here and added by the client.
 */
export default defineEventHandler((event) => {
  if (event.method !== 'GET' && event.method !== 'HEAD') return

  const query = new URLSearchParams(event.path.replace(/^[^?]*/, ''))
  const startParam = takeStartParam(query)
  const page = startParam && findStartPage(startParam, query)
  if (!page) return

  // A cache that ignores the query would send every visitor of this page there.
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return sendRedirect(event, joinURL(useRuntimeConfig(event).app.baseURL, page.pathname + page.search))
})
