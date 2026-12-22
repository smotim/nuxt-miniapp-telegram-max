/** Lets a test call the module the way the app's own code would. */
export default defineNuxtPlugin(() => {
  window.__miniApp = useMiniApp()
})
