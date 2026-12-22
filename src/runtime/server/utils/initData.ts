import { createError, getHeader } from 'h3'
import type { H3Event } from 'h3'
import { useRuntimeConfig } from '#imports'
import { parseInitData } from '../../shared/initData'
import { validateInitData } from '../../shared/validate'
import type { InitDataFailure } from '../../shared/validate'
import type { MessengerClient, MiniAppInitData } from '../../types'

export { parseInitData, validateInitData }

export interface RequireMiniAppInitDataOptions {
  maxAge?: number | false
}

/** Why a request was answered with 401, in `data.reason`. `unconfigured`: there is no token for this messenger. */
export type MiniAppRequestFailure = InitDataFailure | 'unconfigured'

export interface MiniAppRequest {
  client: MessengerClient
  /** Raw init data, as received. */
  initData: string
  data: MiniAppInitData
}

/** Messengers the log already has a line about. */
const reported = new Set<MessengerClient>()

/**
 * Reads init data from the request header (`X-Telegram-Init-Data` or
 * `X-Max-Init-Data` by default — the same names `useMiniApp().initDataHeaders()`
 * sends), checks it with the bot token from runtime config and returns it.
 * Answers 401 otherwise, with the reason in `data.reason`.
 */
export async function requireMiniAppInitData(
  event: H3Event,
  options: RequireMiniAppInitDataOptions = {},
): Promise<MiniAppRequest> {
  const config = useRuntimeConfig(event)
  const headers = config.public.miniApps.initDataHeaders
  const tokens = { telegram: config.miniApps.telegramBotToken, max: config.miniApps.maxBotToken }

  // Both, when they share one header name: then the signature tells whose init data it is.
  const senders = (['telegram', 'max'] as const).filter(client => getHeader(event, headers[client]))
  if (!senders.length) throw unauthorized('missing')

  const checkable = senders.filter(client => tokens[client])
  if (!checkable.length) {
    reportMissingToken(senders[0]!)
    throw unauthorized('unconfigured')
  }

  for (const client of checkable) {
    const initData = getHeader(event, headers[client])!
    const result = await validateInitData(initData, tokens[client], { maxAge: options.maxAge })
    if (result.valid) return { client, initData, data: result.data }
    if (result.reason !== 'signature') throw unauthorized(result.reason)
  }
  throw unauthorized('signature')
}

function unauthorized(reason: MiniAppRequestFailure): Error {
  const statusMessage = reason === 'missing' ? 'Mini app init data required' : 'Invalid mini app init data'
  return createError({ statusCode: 401, statusMessage, data: { reason } })
}

/** Once: the header may come from anyone, to an app that lives in one messenger only. */
function reportMissingToken(client: MessengerClient): void {
  if (reported.has(client)) return
  reported.add(client)
  console.warn(`nuxt-miniapp-telegram-max: a request with init data of ${client} is refused, NUXT_MINI_APPS_${client.toUpperCase()}_BOT_TOKEN is not set`)
}
