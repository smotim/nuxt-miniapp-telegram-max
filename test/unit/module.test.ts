// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { loadNuxt, logger } from '@nuxt/kit'
import type { NuxtConfig } from '@nuxt/schema'
import { describe, expect, it, vi } from 'vitest'

/** What the module says while Nuxt starts with this config. */
async function warningsOf(overrides: NuxtConfig): Promise<string[]> {
  const warn = vi.fn()
  logger.mockTypes(type => (type === 'warn' ? warn : () => {}))
  const nuxt = await loadNuxt({ cwd: fileURLToPath(new URL('../fixtures/basic', import.meta.url)), overrides })
  await nuxt.close()
  return warn.mock.calls.map(([message]) => String(message))
}

describe('the module', () => {
  it('tells an app to remove its own tag for the script of a messenger', async () => {
    const src = 'https://telegram.org/js/telegram-web-app.js?65'
    expect(await warningsOf({ app: { head: { script: [{ src }] } } })).toEqual([expect.stringContaining(`app.head.script has ${src}. Remove it`)])
    expect(await warningsOf({ app: { head: { script: [{ src: 'https://example.com/a.js' }, { innerHTML: '1' }] } } })).toEqual([])
  })

  it('does not start with an option it cannot follow', async () => {
    await expect(warningsOf({ miniApps: { startRoute: '~~/shared/nowhere' } })).rejects.toThrow('miniApps.startRoute is \'~~/shared/nowhere\', and there is no such file')
    await expect(warningsOf({ miniApps: { colorSchemeAttribute: 'class' } })).rejects.toThrow('miniApps.colorSchemeAttribute cannot be \'class\'')
  })
})
