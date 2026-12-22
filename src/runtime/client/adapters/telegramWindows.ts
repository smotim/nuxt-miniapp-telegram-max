import type { SdkWindow } from '../launch'

/**
 * Telegram for Android counts the popups asked for within 150 ms after another
 * one closed. The third it ignores, and any other in the 3 seconds after it.
 */
const PAUSE_MS = 200

/** How long a window may be on its way: Telegram asks its server about the file or the message first. */
const OPENING_MS = 10_000

type TelegramRequest = 'popup' | 'share' | 'download' | 'writeAccess'

/** What Telegram's app sends when nothing came of a request. */
const REFUSALS: Record<TelegramRequest, [event: string, data: Record<string, unknown>]> = {
  popup: ['popup_closed', {}],
  share: ['prepared_message_failed', { error: 'UNKNOWN_ERROR' }],
  download: ['file_download_requested', { status: 'cancelled' }],
  writeAccess: ['write_access_requested', { status: 'cancelled' }],
}

/**
 * Telegram's own windows — a popup, the share sheet, the download prompt —
 * opened one after another: the script throws at a second one of a kind.
 *
 * The returned function opens a window now, or when the ones before it have
 * closed. It throws if the script refuses at once; the promise rejects if that
 * happens later or if Telegram never answers.
 */
export function createTelegramWindows() {
  let last: Promise<unknown> | undefined

  return <T>(request: TelegramRequest, open: (answer: (value: T) => void) => void): Promise<T> => {
    const answer = last ? last.then(() => ask(request, open)) : ask(request, open)
    const closed = answer.catch(() => {}).then(() => new Promise(resolve => setTimeout(resolve, PAUSE_MS)))
    last = closed
    void closed.then(() => {
      if (last === closed) last = undefined
    })
    return answer
  }
}

/**
 * Telegram may ignore a request and say nothing: on Android, one that comes
 * later than 10 seconds after the last tap. Its windows cover the page, so a
 * tap on the page long after the request means there is none to wait for.
 */
function ask<T>(request: TelegramRequest, open: (answer: (value: T) => void) => void): Promise<T> {
  let settle!: (value: T) => void
  let fail!: (reason: Error) => void
  const answer = new Promise<T>((resolve, reject) => {
    settle = resolve
    fail = reject
  })
  open(settle)

  const deadline = Date.now() + OPENING_MS
  const onTap = () => {
    if (Date.now() < deadline) return
    fail(new Error(`nuxt-miniapp-telegram-max: Telegram has not answered the ${request} request`))
    // The script would go on waiting too, and throw at every later request of this kind.
    const { Telegram } = window as SdkWindow
    Telegram?.WebView?.receiveEvent?.(...REFUSALS[request])
  }
  window.addEventListener('pointerdown', onTap, true)
  const stop = () => window.removeEventListener('pointerdown', onTap, true)
  answer.then(stop, stop)

  return answer
}
