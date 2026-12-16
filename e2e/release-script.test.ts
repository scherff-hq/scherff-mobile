import { expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SCRIPT = join(import.meta.dir, '..', 'scripts', 'release-ota.sh')

function release(badging: string, code: string): { status: number; stderr: string } {
  const dir = mkdtempSync(join(tmpdir(), 'release-ota-'))
  writeFileSync(join(dir, 'ota-admin-token'), 'token\n')
  writeFileSync(join(dir, 'app.apk'), 'apk')
  const aapt = join(dir, 'aapt2')
  writeFileSync(aapt, `#!/usr/bin/env bash\ncat <<'EOF'\n${badging}\nEOF\n`)
  chmodSync(aapt, 0o755)
  const run = Bun.spawnSync(['bash', SCRIPT, 'apk', join(dir, 'app.apk'), code, 'notes'], {
    env: { PATH: process.env.PATH ?? '', SCHERFF_HUB_ORIGIN: 'http://127.0.0.1:9', SCHERFF_SECRETS_DIR: dir, AAPT2: aapt },
  })
  return { status: run.exitCode, stderr: run.stderr.toString() }
}

const badging = (name: string, code: string): string => `package: name='${name}' versionCode='${code}' versionName='0.1.0' platformBuildVersionName='15'`

test('refuses an apk whose package differs from the app id', () => {
  const run = release(badging('com.other.app', '12'), '12')
  expect(run.status).not.toBe(0)
  expect(run.stderr).toContain('expected com.scherffhq.mobile')
})

test('refuses an apk whose version code differs from the argument', () => {
  const run = release(badging('com.scherffhq.mobile', '13'), '12')
  expect(run.status).not.toBe(0)
  expect(run.stderr).toContain('apk versionCode is 13, not 12')
})

test('prints a clear message when aapt2 cannot be found', () => {
  const dir = mkdtempSync(join(tmpdir(), 'release-ota-'))
  writeFileSync(join(dir, 'ota-admin-token'), 'token\n')
  writeFileSync(join(dir, 'app.apk'), 'apk')
  const run = Bun.spawnSync(['bash', SCRIPT, 'apk', join(dir, 'app.apk'), '12', 'notes'], {
    env: { PATH: process.env.PATH ?? '', HOME: dir, ANDROID_HOME: join(dir, 'no-sdk'), SCHERFF_HUB_ORIGIN: 'http://127.0.0.1:9', SCHERFF_SECRETS_DIR: dir },
  })
  expect(run.exitCode).toBe(1)
  expect(run.stderr.toString()).toContain('aapt2 not found')
})
