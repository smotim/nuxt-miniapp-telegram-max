/** `/?redirect=/events/5`: a plugin of the app goes on before Nuxt has made its own first navigation. */
export default defineNuxtPlugin(async () => {
  const { redirect } = useRoute().query
  if (redirect) await navigateTo(String(redirect))
})
