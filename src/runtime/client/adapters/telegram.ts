import type {
  ColorScheme,
  DownloadStatus,
  MiniAppPopupButton,
  MiniAppPopupParams,
  ShareStatus,
  TelegramMiniAppSdk,
  TelegramWebApp,
} from '../../types'
import { backButton } from '../backButton'
import { callSdkSafely, isLinkOf, openFromMiniApp } from './shared'
import { createTelegramWindows } from './telegramWindows'

const TELEGRAM_LINK_HOSTS = ['t.me', 'telegram.me']

/** Why Telegram has not sent the message, where it is not a plain failure. */
const SHARE_REFUSALS: Partial<Record<string, ShareStatus>> = {
  USER_DECLINED: 'cancelled',
  UNSUPPORTED: 'unsupported',
}

export function createTelegramSdk(tg: TelegramWebApp, platformOfLaunch: string | null): TelegramMiniAppSdk {
  const colorScheme = (): ColorScheme => (tg.colorScheme === 'dark' ? 'dark' : 'light')
  const openWindow = createTelegramWindows()

  /** The script has every method whatever the client: in one too old it throws, or does nothing at all. */
  const isSince = (version: string) => tg.isVersionAtLeast?.(version) ?? true
  const has = (method: keyof TelegramWebApp, version: string) => typeof tg[method] === 'function' && isSince(version)

  // The callback of shareMessage says only that the message was not sent; the events say why.
  let answerShare: (status: ShareStatus) => void = () => {}
  callSdkSafely(() => tg.onEvent?.('shareMessageSent', () => answerShare('shared')))
  callSdkSafely(() => tg.onEvent?.('shareMessageFailed', ({ error }) => answerShare(SHARE_REFUSALS[String(error)] ?? 'failed')))

  function showPopup(params: MiniAppPopupParams): Promise<string | null> | null {
    const popup = nativePopup(params)
    if (!popup || !has('showPopup', '6.2')) return null
    try {
      return openWindow<string | null>('popup', answer => tg.showPopup!(popup, answer)).catch(() => null)
    }
    catch {
      return null
    }
  }

  return {
    client: 'telegram',
    raw: tg,
    platform: platformOfLaunch || tg.platform || 'unknown',
    get colorScheme() {
      return colorScheme()
    },
    onColorSchemeChange(callback) {
      const listener = () => callback(colorScheme())
      callSdkSafely(() => tg.onEvent?.('themeChanged', listener))
      return () => callSdkSafely(() => tg.offEvent?.('themeChanged', listener))
    },

    ready: () => callSdkSafely(() => tg.ready?.()),
    close: () => callSdkSafely(() => tg.close?.()),
    expand: () => callSdkSafely(() => tg.expand?.()),
    setVerticalSwipes: enabled => callSdkSafely(() => (enabled ? tg.enableVerticalSwipes?.() : tg.disableVerticalSwipes?.())),
    setClosingConfirmation: enabled => callSdkSafely(() => (enabled ? tg.enableClosingConfirmation?.() : tg.disableClosingConfirmation?.())),

    openLink: url => openFromMiniApp(url, link => tg.openLink?.(link.href)),
    openInternalLink: url => openFromMiniApp(url, link => (
      isLinkOf(link, TELEGRAM_LINK_HOSTS) && tg.openTelegramLink ? tg.openTelegramLink(link.href) : tg.openLink?.(link.href)
    )),

    haptics: {
      supported: !!tg.HapticFeedback && isSince('6.1'),
      impact: style => callSdkSafely(() => tg.HapticFeedback?.impactOccurred?.(style)),
      notification: type => callSdkSafely(() => tg.HapticFeedback?.notificationOccurred?.(type)),
      selection: () => callSdkSafely(() => tg.HapticFeedback?.selectionChanged?.()),
    },
    pushBackButton: backButton.push,

    showPopup,
    showConfirm: message => showPopup({ message, buttons: [{ type: 'ok' }, { type: 'cancel' }] })?.then(id => id === 'ok') ?? null,

    async downloadFile(url, fileName) {
      if (!has('downloadFile', '8.0')) return 'unsupported'
      try {
        return await openWindow<DownloadStatus>('download', answer => (
          tg.downloadFile!({ url, file_name: fileName }, accepted => answer(accepted ? 'downloading' : 'cancelled'))
        ))
      }
      catch {
        return 'failed'
      }
    },

    canSharePreparedMessage: () => has('shareMessage', '8.0'),
    async sharePreparedMessage(messageId) {
      if (!has('shareMessage', '8.0')) return 'unsupported'
      try {
        return await openWindow<ShareStatus>('share', (answer) => {
          answerShare = answer
          tg.shareMessage!(messageId)
        })
      }
      catch {
        return 'failed'
      }
    },

    canRequestWriteAccess: () => has('requestWriteAccess', '6.9'),
    async requestWriteAccess() {
      if (!has('requestWriteAccess', '6.9')) return false
      try {
        return await openWindow<boolean>('writeAccess', answer => tg.requestWriteAccess!(answer))
      }
      catch {
        return false
      }
    },
  }
}

/** The popup as Telegram takes it, or null when it would throw at it: by the time its turn comes it has been promised. */
function nativePopup({ title = '', message, buttons = [{ type: 'ok' }] }: MiniAppPopupParams): MiniAppPopupParams | null {
  const fits = (text: string, min: number, max: number) => text.trim().length >= min && text.trim().length <= max
  const fitsButton = ({ id = '', type, text = '' }: MiniAppPopupButton) => (
    id.length <= 64 && ((type !== 'default' && type !== 'destructive') || fits(text, 1, 64))
  )
  if (!fits(title, 0, 64) || !fits(message, 1, 256)) return null
  if (!buttons.length || buttons.length > 3 || !buttons.every(fitsButton)) return null

  // An answer without an id would be an empty string, whichever button it was.
  return { title, message, buttons: buttons.map(button => ({ ...button, id: button.id || button.type })) }
}
