/** Every address the app's middleware sees: a launch must look like an ordinary visit. */
export default defineNuxtRouteMiddleware((to) => {
  if (import.meta.server) return
  window.__navigations ||= []
  window.__navigations.push(to.fullPath)
})
