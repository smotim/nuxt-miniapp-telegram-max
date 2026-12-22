import { watch } from 'vue'
import type { NuxtApp, Plugin } from '#app'
import { defineNuxtPlugin, useRuntimeConfig } from '#imports'
import type { MaxWebApp, MiniAppSdk, TelegramWebApp } from './types'
import { createMaxSdk } from './client/adapters/max'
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
  withLaunchHash,
} from './client/launch'
import type { Launch } from './client/launch'
import { loadSdk } from './client/sdk'
import { client, colorScheme, initDataHeaderNames, launch, sdkMissing, setMiniApp, startParam } from './client/state'
import { localSet } from './client/storage'

/*
 * Runs before Nuxt's router (`order` in module.ts), and everything the app
 * needs is ready when it returns. So the launch parameters are out of the
 * address before the router reads it — init data never gets into the route —
 * and the app's plugins and route middleware read `useMiniApp()` as final. That
 * is also why the outcome is state (`startParam`, `sdkMissing`) and not runtime
 * hooks: the app would register its handlers after the hooks were called.
 */
const plugin: Plugin = defineNuxtPlugin({
  name: 'nuxt-miniapp-telegram-max',
  async setup(nuxtApp) {
    const options = useRuntimeConfig().public.miniApps
    Object.assign(initDataHeaderNames, options.initDataHeaders)
    const launched = findLaunch()

    if (launched) {
      document.documentElement.classList.add(CLASS_PREFIX + launched.client)
      const raw = await withLaunchHash(launched, () => loadSdk(launched.client, options[launched.client].sdkUrl, options.sdkTimeout))

      // No SDK — no network, a blocked CDN — and the app goes on as the website.
      // Init data still signs requests, and the start parameter still counts.
      const sdk = raw ? createSdk(launched, raw) : createWebSdk()
      sdkMissing.value = !raw
      setMiniApp(sdk, launched.client, launched.initData)

      if (options.expand) sdk.expand()
      if (!options.verticalSwipes) sdk.setVerticalSwipes(false)
      if (options.autoReady) nuxtApp.hooks.hookOnce('app:suspense:resolve', () => sdk.ready())

      // After a reload it would take the user back to the page of the link.
      if (!launched.reloaded) startParam.value = launch.value?.startParam ?? launchParam(launched, 'startParam')
      rememberLaunch(nuxtApp, launched)
    }
    else {
      setMiniApp(createWebSdk(), 'web', '')
    }

    if (options.cleanLaunchHash) {
      stripLaunchHash()
      restartOnNewLaunch(launched)
    }
    syncColorSchemeAttribute(options.colorSchemeAttribute)
  },
})

export default plugin

/** For reloads of the tab, and only now: until the start parameter is out, a reload is still the same start. */
function rememberLaunch(nuxtApp: NuxtApp, launched: Launch): void {
  if (keepLaunch(launched)) return
  // Before the router's first navigation, which it makes on the same hook.
  nuxtApp.hooks.hookOnce('app:created', () => {
    nuxtApp.$router.afterEach(() => keepLaunchInHistory(launched))
  })
}

function createSdk(launched: Launch, raw: TelegramWebApp | MaxWebApp): MiniAppSdk {
  const platform = launchParam(launched, 'platform')
  return launched.client === 'telegram'
    ? createTelegramSdk(raw as TelegramWebApp, platform)
    : createMaxSdk(raw as MaxWebApp, platform)
}

/** Mirrors the color scheme into an attribute on <html>; the messenger's own is also remembered for the next launch. */
function syncColorSchemeAttribute(attribute: string): void {
  if (!attribute) return
  watch(colorScheme, (scheme) => {
    document.documentElement.setAttribute(attribute, scheme)
    if (client.value !== 'web' && !sdkMissing.value) localSet('color-scheme', scheme)
  }, { immediate: true })
}
