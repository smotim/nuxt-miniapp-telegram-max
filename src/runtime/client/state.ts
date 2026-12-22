import { shallowRef } from 'vue'
import { parseInitData } from '../shared/initData'
import type { ColorScheme, MessengerClient, MiniAppClient, MiniAppInitData, MiniAppSdk } from '../types'
import { createWebSdk } from './adapters/web'
import { backButton } from './backButton'

/*
 * Module variables, not useState, for two reasons:
 * - the SDK is called from handlers after an `await`, where useState throws
 *   «nuxt instance unavailable»;
 * - inside useState Vue made the raw SDK reactive and every deep traversal
 *   threw on its read-only properties («'get' on proxy: property 'BackButton'…»).
 * Only the client plugin writes here. On the server they keep their initial
 * values (the website) and are shared by requests harmlessly: nothing writes.
 */
const sdk = shallowRef<MiniAppSdk>(createWebSdk())

/** Where the app runs. Differs from the client of the SDK while that has not come. */
export const client = shallowRef<MiniAppClient>('web')
export const colorScheme = shallowRef<ColorScheme>('light')
export const initData = shallowRef('')
export const launch = shallowRef<MiniAppInitData | null>(null)
export const startParam = shallowRef<string | null>(null)
export const sdkMissing = shallowRef(false)

/**
 * Header names for init data, copied from runtime config by the plugin:
 * `initDataHeaders()` runs in handlers after `await`, where useRuntimeConfig()
 * has no Nuxt instance to read from.
 */
export const initDataHeaderNames: Record<MessengerClient, string> = {
  telegram: 'X-Telegram-Init-Data',
  max: 'X-Max-Init-Data',
}

let stopColorScheme: () => void = () => {}

export function currentSdk(): MiniAppSdk {
  return sdk.value
}

export function setLaunch(clientValue: MessengerClient, rawInitData: string): void {
  client.value = clientValue
  initData.value = rawInitData
  launch.value = rawInitData ? parseInitData(rawInitData) : null
}

export function setSdk(next: MiniAppSdk): void {
  sdk.value = next
  backButton.connect(next.raw?.BackButton)

  stopColorScheme()
  colorScheme.value = next.colorScheme
  stopColorScheme = next.onColorSchemeChange((scheme) => {
    colorScheme.value = scheme
  })
}
