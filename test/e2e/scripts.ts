import { access, mkdir, writeFile } from 'node:fs/promises'
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'
import { fileURLToPath } from 'node:url'

/**
 * The messengers' own scripts. The end-to-end tests run against them rather
 * than against stand-ins: a stand-in repeats what its author already believes
 * about the script. They are not ours to commit, so each run downloads them.
 */
export const SCRIPTS = {
  telegram: 'https://telegram.org/js/telegram-web-app.js',
  max: 'https://st.max.ru/js/max-web-app.js',
} as const

const CACHE = new URL('../../node_modules/.cache/nuxt-miniapp-telegram-max/', import.meta.url)

export function scriptPath(client: keyof typeof SCRIPTS): string {
  return fileURLToPath(new URL(`${client}.js`, CACHE))
}

/** Vitest's global setup: fresh copies, or the ones of the previous run when there is no network. */
export default async function downloadScripts(): Promise<void> {
  // By itself Node gives an address up after 250 ms (500 in Node 26), and a lost packet takes a second to send again.
  setDefaultAutoSelectFamilyAttemptTimeout(5_000)
  await mkdir(CACHE, { recursive: true })
  await Promise.all((Object.keys(SCRIPTS) as Array<keyof typeof SCRIPTS>).map(async (client) => {
    try {
      const response = await fetch(SCRIPTS[client], { signal: AbortSignal.timeout(30_000) })
      if (!response.ok) throw new Error(`${SCRIPTS[client]} answered ${response.status}`)
      await writeFile(scriptPath(client), await response.text())
    }
    catch (error) {
      await access(scriptPath(client)).catch(() => {
        throw error
      })
      console.warn(`${SCRIPTS[client]} is out of reach: testing against the copy of the previous run`)
    }
  }))
}
