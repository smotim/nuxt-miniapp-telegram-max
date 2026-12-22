import { watch } from 'vue'
import type { NuxtApp, Plugin } from '#app'
import { defineNuxtPlugin, useRuntimeConfig } from '#imports'
import type { MaxWebApp, MiniAppSdk, TelegramWebApp } from './types'
import { createMaxSdk } from './client/adapters/max'
import { createPendingSdk } from './client/adapters/pending'
import { createTelegramSdk } from './client/adapters/telegram'
import { createWebSdk } from './client/adapters/web'
import {
  CLASS_PREFIX,
  findLaunch,
  keepLaunch,
  keepLaunchInHistory,
  launchParam,
  restartOnNewLaunch,
  stripLaunchHash,
} from './client/launch'
import type { Launch } from './client/launch'
import { connectSdk } from './client/sdk'
import type { RawSdk } from './client/sdk'
import { openStartPage } from './client/startPage'
import { client, colorScheme, currentSdk, initDataHeaderNames, launch, sdkMissing, setLaunch, setSdk, startParam } from './client/state'
import { localSet } from './client/storage'
import { takeStartParam } from './shared/startPage'

/*
 * Runs before Nuxt's router (`order` in module.ts), and everything the app
 * needs is ready when it returns. So the launch parameters are out of the
 * address before the router reads it — init data never gets into the route —
 * and the app's plugins and route middleware already find the client, the init
 * data and the start parameter in `useMiniApp()`. That is also why the outcome
 * is state (`startParam`, `sdkMissing`) and not runtime hooks: the app would
 * register its handlers after the hooks were called.
 *
 * Only the SDK may come later, when the network is that bad. Until then its
 * methods do what they do on the website.
 */
const plugin: Plugin = defineNuxtPlugin({
  name: 'nuxt-miniapp-telegram-max',
  async setup(nuxtApp) {
    const { app: { baseURL }, public: { miniApps: options } } = useRuntimeConfig()
    Object.assign(initDataHeaderNames, options.initDataHeaders)
    const launched = findLaunch()
    const query = new URLSearchParams(window.location.search)
    const paramInAddress = takeStartParam(query) ?? (launched?.reloaded === false ? launchParam(launched, 'startParam') : null)

    if (launched) {
      document.documentElement.classList.add(CLASS_PREFIX + launched.client)
      setLaunch(launched.client, launched.initData)
      const connected = connect(launched, options[launched.client].sdkUrl)

      if (options.expand) currentSdk().expand()
      if (!options.verticalSwipes) currentSdk().setVerticalSwipes(false)
      if (options.autoReady) nuxtApp.hooks.hookOnce('app:suspense:resolve', () => currentSdk().ready())

      await Promise.race([connected, new Promise(resolve => setTimeout(resolve, options.sdkTimeout))])

      // After a reload it would take the user back to the page of the link.
      if (!launched.reloaded) startParam.value = launch.value?.startParam ?? paramInAddress
      rememberLaunch(nuxtApp, launched)
    }
    else {
      setSdk(createWebSdk())
    }

    if (options.cleanLaunchHash) {
      stripLaunchHash()
      restartOnNewLaunch(launched)
    }
    const param = paramInAddress ?? startParam.value
    if (param) openStartPage(nuxtApp, { param, query, pending: !!paramInAddress }, baseURL)
    syncColorSchemeAttribute(options.colorSchemeAttribute)
  },
})

export default plugin

/** Resolves when the SDK is there or the first attempt has failed; the SDK takes over from the stand-in whenever it comes. */
function connect(launched: Launch, src: string): Promise<void> {
  const pending = createPendingSdk()
  setSdk(pending.sdk)
  sdkMissing.value = true

  return connectSdk(launched, src, (raw) => {
    const sdk = createSdk(launched, raw)
    setSdk(sdk)
    sdkMissing.value = false
    pending.handOver(sdk)
  })
}

function createSdk(launched: Launch, raw: RawSdk): MiniAppSdk {
  const platform = launchParam(launched, 'platform')
  return launched.client === 'telegram'
    ? createTelegramSdk(raw as TelegramWebApp, platform)
    : createMaxSdk(raw as MaxWebApp, platform)
}

/** For reloads of the tab, and only now: until the start parameter is out, a reload is still the same start. */
function rememberLaunch(nuxtApp: NuxtApp, launched: Launch): void {
  if (keepLaunch(launched)) return
  // The router is there by then. It has already navigated, and maybe for the last time before the reload.
  nuxtApp.hooks.hookOnce('app:created', () => {
    keepLaunchInHistory(launched)
    nuxtApp.$router.afterEach(() => keepLaunchInHistory(launched))
  })
}

/** Mirrors the color scheme into an attribute on <html>; Telegram's own is also remembered for the next launch. */
function syncColorSchemeAttribute(attribute: string): void {
  if (!attribute) return
  watch([colorScheme, sdkMissing], ([scheme, missing]) => {
    document.documentElement.setAttribute(attribute, scheme)
    if (client.value === 'telegram' && !missing) localSet('color-scheme', scheme)
  }, { immediate: true })
}
