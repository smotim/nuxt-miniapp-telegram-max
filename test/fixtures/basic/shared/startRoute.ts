/** `event_5`, or `to_` with any path in base64url: what a start parameter most often is. */
export default function startRoute(param: string) {
  const [, type, value] = /^([a-z]+)_(.+)$/.exec(param) ?? []
  if (type === 'event') return `/events/${value}`
  if (type === 'to') return atob(value!.replaceAll('-', '+').replaceAll('_', '/'))
}
