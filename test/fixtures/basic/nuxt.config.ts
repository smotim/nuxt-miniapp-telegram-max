import MiniApps from '../../../src/module'

export default defineNuxtConfig({
  modules: [MiniApps],
  app: {
    head: {
      // A script of the app itself: it goes by what the early one has done to <html>.
      script: [{ innerHTML: 'window.__atStart = [document.documentElement.className, document.documentElement.dataset.colorScheme]' }],
    },
  },
  runtimeConfig: {
    miniApps: {
      telegramBotToken: '1:telegram-test-token',
      maxBotToken: '2:max-test-token',
    },
  },
  routeRules: {
    // A page no server middleware stands before.
    '/landing': { prerender: true },
  },
  compatibilityDate: 'latest',
  miniApps: {
    startRoute: '~~/shared/startRoute',
    sdkTimeout: 2_000,
    colorSchemeAttribute: 'data-color-scheme',
  },
})
