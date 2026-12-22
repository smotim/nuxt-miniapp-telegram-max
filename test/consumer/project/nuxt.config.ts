export default defineNuxtConfig({
  modules: ['nuxt-miniapp-telegram-max'],
  compatibilityDate: '2026-12-01',
  miniApps: {
    startRoute: '~~/shared/startRoute',
    initDataHeaders: { telegram: 'X-Init-Data' },
  },
})
