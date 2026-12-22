import MiniApps from '../../../src/module'

export default defineNuxtConfig({
  modules: [MiniApps],
  runtimeConfig: {
    miniApps: {
      telegramBotToken: '1:telegram-test-token',
      maxBotToken: '2:max-test-token',
    },
  },
  compatibilityDate: 'latest',
  miniApps: {
    sdkTimeout: 2_000,
    colorSchemeAttribute: 'data-color-scheme',
  },
})
