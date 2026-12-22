/*
 * Builds, type-checks and starts a project that has the module as npm gets it:
 * only here it shows when the package lacks a file or a dependency.
 * Usage: node test/consumer/check.mjs package.tgz
 */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout } from 'node:timers/promises'

const { devDependencies: versions } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
const packed = resolve(process.argv[2])
const directory = await mkdtemp(join(tmpdir(), 'consumer-'))
const PORT = '3990'
let server

const pnpm = (...args) => execFileSync('pnpm', args, { cwd: directory, stdio: 'inherit' })

async function get(path, headers) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      return await fetch(`http://127.0.0.1:${PORT}${path}`, { redirect: 'manual', headers })
    }
    catch {
      await setTimeout(100)
    }
  }
  throw new Error('the server has not started')
}

try {
  await cp(new URL('project', import.meta.url), directory, { recursive: true })
  await writeFile(join(directory, 'package.json'), JSON.stringify({
    private: true,
    type: 'module',
    dependencies: { 'nuxt': versions.nuxt, 'nuxt-miniapp-telegram-max': `file:${packed}` },
    devDependencies: { 'typescript': versions.typescript, 'vue-tsc': versions['vue-tsc'] },
  }))
  pnpm('install')
  pnpm('exec', 'nuxt', 'build')
  pnpm('exec', 'vue-tsc', '-b', '--noEmit')

  server = spawn(process.execPath, ['.output/server/index.mjs'], { cwd: directory, env: { ...process.env, HOST: '127.0.0.1', PORT }, stdio: 'inherit' })
  assert.match(await (await get('/')).text(), /mini-app-/)
  assert.equal((await get('/?tgWebAppStartParam=event_42', { accept: 'text/html' })).headers.get('location'), '/events/42')
  const refused = await get('/api/me')
  assert.deepEqual([refused.status, (await refused.json()).data], [401, { reason: 'missing' }])
}
finally {
  server?.kill()
  await rm(directory, { recursive: true, force: true })
}
