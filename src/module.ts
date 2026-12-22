import { addImports, addPlugin, addServerHandler, addServerImports, createResolver, defineNuxtModule, findPath, useLogger } from '@nuxt/kit'
import { defu } from 'defu'
import { CLASS_PREFIX, earlyDetect, STORAGE_PREFIX } from './early'
import type { EarlyDetectOptions } from './early'

export type * from './runtime/types'
export type { InitDataFailure, InitDataValidation, ValidateInitDataOptions } from './runtime/shared/validate'
export type { MiniAppRequest, MiniAppRequestFailure, RequireMiniAppInitDataOptions } from './runtime/server/utils/initData'

export interface ModuleOptions {
  telegram: {
    /** telegram-web-app.js. Point it at your own copy where telegram.org is slow to reach. */
    sdkUrl: string
  }
  max: {
    sdkUrl: string
  }
  /**
   * A file with a function from the start parameter of a link to the page to
   * open: `'~~/shared/startRoute'` with `param => param === 'faq' ? '/help' : null`
   * (type `StartRoute`). It runs on the server too. Empty: every link opens the
   * same page, and the parameter is in `useMiniApp().startParam`.
   */
  startRoute: string
  /** How long hydration waits for the SDK script, ms. One that comes later is still connected. */
  sdkTimeout: number
  /**
   * An inline script in <head> marks <html> before the first paint, with
   * `mini-app-telegram` / `mini-app-max` and the color scheme, and starts
   * fetching the SDK. Turn off under a CSP without inline scripts — the plugin
   * then does it all, once the app's own code runs.
   */
  earlyDetect: boolean
  /** Call the messenger's `ready()` once the app is hydrated. Turn off to call `useMiniApp().ready()` yourself. */
  autoReady: boolean
  /** Remove launch parameters from the address bar once read. */
  cleanLaunchHash: boolean
  /** Open Telegram mini apps at full height. */
  expand: boolean
  /** Swipe down closes the app. Turn off when the page has its own vertical gestures. */
  verticalSwipes: boolean
  /**
   * Set the color scheme as this attribute on <html> (e.g. `data-color-scheme`);
   * empty to leave <html> alone. Not `class`: it holds `mini-app-telegram`.
   */
  colorSchemeAttribute: string
  /**
   * Header names for init data, shared by `useMiniApp().initDataHeaders()` and
   * `requireMiniAppInitData()`. One name for both messengers will do.
   */
  initDataHeaders: {
    telegram?: string
    max?: string
  }
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: 'nuxt-miniapp-telegram-max',
    configKey: 'miniApps',
    compatibility: { nuxt: '^4.0.0' },
  },
  defaults: {
    telegram: { sdkUrl: 'https://telegram.org/js/telegram-web-app.js' },
    max: { sdkUrl: 'https://st.max.ru/js/max-web-app.js' },
    startRoute: '',
    sdkTimeout: 5_000,
    earlyDetect: true,
    autoReady: true,
    cleanLaunchHash: true,
    expand: false,
    verticalSwipes: true,
    colorSchemeAttribute: '',
    initDataHeaders: {
      telegram: 'X-Telegram-Init-Data',
      max: 'X-Max-Init-Data',
    },
  },
  async setup(options, nuxt) {
    const resolver = createResolver(import.meta.url)
    if (options.colorSchemeAttribute === 'class') {
      throw new Error('nuxt-miniapp-telegram-max: miniApps.colorSchemeAttribute cannot be \'class\', which holds mini-app-telegram and mini-app-max')
    }

    nuxt.options.runtimeConfig.public.miniApps = defu(nuxt.options.runtimeConfig.public.miniApps, {
      telegram: options.telegram,
      max: options.max,
      sdkTimeout: options.sdkTimeout,
      autoReady: options.autoReady,
      cleanLaunchHash: options.cleanLaunchHash,
      expand: options.expand,
      verticalSwipes: options.verticalSwipes,
      colorSchemeAttribute: options.colorSchemeAttribute,
      initDataHeaders: options.initDataHeaders,
    })
    // Bot tokens are server-only: NUXT_MINI_APPS_TELEGRAM_BOT_TOKEN, NUXT_MINI_APPS_MAX_BOT_TOKEN.
    nuxt.options.runtimeConfig.miniApps = defu(nuxt.options.runtimeConfig.miniApps, {
      telegramBotToken: '',
      maxBotToken: '',
    })

    const ownScript = nuxt.options.app.head.script?.map(({ src }) => String(src)).find(src => /\/(?:telegram|max)-web-app\.js/.test(src))
    if (ownScript) {
      useLogger('nuxt-miniapp-telegram-max').warn(
        `app.head.script has ${ownScript}. Remove it: the module loads the messenger's script itself, and only inside the messenger. `
        + 'The address of your own copy goes into miniApps.telegram.sdkUrl or miniApps.max.sdkUrl.',
      )
    }

    if (options.earlyDetect) {
      const early: EarlyDetectOptions = {
        storagePrefix: STORAGE_PREFIX,
        classPrefix: CLASS_PREFIX,
        attribute: options.colorSchemeAttribute,
        scripts: { telegram: options.telegram.sdkUrl, max: options.max.sdkUrl },
        dev: nuxt.options.dev,
      }
      nuxt.options.app.head.script ||= []
      nuxt.options.app.head.script.push({
        key: 'nuxt-miniapp-telegram-max',
        innerHTML: `(${earlyDetect.toString()})(${JSON.stringify(early)})`,
        tagPriority: 'critical',
      })
    }

    nuxt.options.alias['#miniapp-start-route'] = options.startRoute
      ? await findStartRoute(options.startRoute)
      : resolver.resolve('./runtime/shared/noStartRoute')
    // A server that renders nothing has nothing to hurry for: the browser opens the page itself.
    if (options.startRoute && nuxt.options.ssr) {
      addServerHandler({ middleware: true, handler: resolver.resolve('./runtime/server/middleware/startPage') })
    }

    // Before Nuxt's router, which reads the address at -20.
    addPlugin({ src: resolver.resolve('./runtime/plugin.client'), mode: 'client', order: -25 })

    addImports(['useMiniApp', 'useMiniAppBackButton', 'useMiniAppHaptics', 'useMiniAppClosingConfirmation'].map(name => ({
      name,
      from: resolver.resolve(`./runtime/composables/${name}`),
    })))
    addServerImports(['validateInitData', 'requireMiniAppInitData', 'parseInitData'].map(name => ({
      name,
      from: resolver.resolve('./runtime/server/utils/initData'),
    })))
  },
})

async function findStartRoute(file: string): Promise<string> {
  const path = await findPath(file)
  if (!path) throw new Error(`nuxt-miniapp-telegram-max: miniApps.startRoute is '${file}', and there is no such file`)
  return path
}
