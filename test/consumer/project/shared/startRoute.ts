import type { StartRoute } from 'nuxt-miniapp-telegram-max'

const startRoute: StartRoute = (param) => {
  const [type, id] = param.split('_')
  if (type === 'event') return `/events/${id}`
}
export default startRoute
