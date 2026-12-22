/** For what must not be done with init data of an hour ago. */
export default defineEventHandler(async (event) => {
  await requireMiniAppInitData(event, { maxAge: 60 })
  return 'ok'
})
