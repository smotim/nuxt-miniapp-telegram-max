import type { MaxMiniAppSdk, MaxWebApp } from '../../types'
import { backButton } from '../backButton'
import { callSdkSafely, isLinkOf, mediaColorScheme, onMediaColorSchemeChange, openFromMiniApp } from './shared'

const MAX_LINK_HOSTS = ['max.ru']

/** The desktop and web clients have no haptics. The web one rejects every call, and the script logs each as an error. */
const PLATFORMS_WITH_HAPTICS = ['ios', 'android']

export function createMaxSdk(max: MaxWebApp, platformOfLaunch: string | null): MaxMiniAppSdk {
  const platform = max.platform || platformOfLaunch || 'unknown'
  const haptics = PLATFORMS_WITH_HAPTICS.includes(platform) ? max.HapticFeedback : undefined

  return {
    client: 'max',
    raw: max,
    platform,
    // No theme in MAX's SDK: the scheme of the system is all there is to go by.
    get colorScheme() {
      return mediaColorScheme()
    },
    onColorSchemeChange: onMediaColorSchemeChange,

    ready: () => callSdkSafely(() => max.ready?.()),
    close: () => callSdkSafely(() => max.close?.()),
    // MAX's SDK has no expand.
    expand: () => {},
    setVerticalSwipes: enabled => callSdkSafely(() => (enabled ? max.enableVerticalSwipes?.() : max.disableVerticalSwipes?.())),
    setClosingConfirmation: enabled => callSdkSafely(() => (enabled ? max.enableClosingConfirmation?.() : max.disableClosingConfirmation?.())),

    openLink: url => openFromMiniApp(url, link => max.openLink?.(link.href)),
    openInternalLink: url => openFromMiniApp(url, link => (
      isLinkOf(link, MAX_LINK_HOSTS) && max.openMaxLink ? max.openMaxLink(link.href) : max.openLink?.(link.href)
    )),

    haptics: {
      supported: !!haptics,
      impact: style => callSdkSafely(() => haptics?.impactOccurred?.(style)),
      notification: type => callSdkSafely(() => haptics?.notificationOccurred?.(type)),
      selection: () => callSdkSafely(() => haptics?.selectionChanged?.()),
    },
    pushBackButton: backButton.push,

    // MAX has no native popups.
    showPopup: () => null,
    showConfirm: () => null,

    downloadFile: (url, fileName) => statusOf(() => max.downloadFile?.(new URL(url, document.baseURI).href, fileName), 'downloading'),
    canSharePreparedMessage: () => typeof max.shareMaxContent === 'function',
    sharePreparedMessage: ({ mid, chatType }) => statusOf(() => max.shareMaxContent?.({ mid, chatType }), 'shared'),
    canRequestWriteAccess: () => false,
    requestWriteAccess: () => Promise.resolve(false),
  }
}

/** MAX answers with a promise, rejected where the client lacks the method or could not do it. */
async function statusOf<TDone extends string>(
  request: () => Promise<{ status?: string } | undefined> | undefined,
  done: TDone,
): Promise<TDone | 'cancelled' | 'failed' | 'unsupported'> {
  try {
    const answer = request()
    if (!answer) return 'unsupported'
    return (await answer)?.status === 'cancelled' ? 'cancelled' : done
  }
  catch (error) {
    return isUnsupported(error) ? 'unsupported' : 'failed'
  }
}

/** By the code of the rejection: `{ error: { code: 'client.unsupported_method.unsupported_method' } }`. */
function isUnsupported(error: unknown): boolean {
  const { code } = (error as { error?: { code?: unknown } } | undefined)?.error ?? {}
  return typeof code === 'string' && /\.(?:not_supported|unsupported_method)$/.test(code)
}
