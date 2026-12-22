import MiniApps from '../../../src/module'

export default defineNuxtConfig({
  modules: [MiniApps],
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
