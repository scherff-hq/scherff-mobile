import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { reactNativeCli } from '@hot-updater/react-native/adapter'
import { standaloneRepository } from '@hot-updater/standalone'
import { defineConfig } from 'hot-updater'
import { hubStorage } from './ota/hub-storage'

function required(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') throw new Error(`${name} is required`)
  return value
}

const secretsDir = process.env.SCHERFF_SECRETS_DIR ?? join(homedir(), '.config', 'scherff-android')
const origin = required('SCHERFF_HUB_ORIGIN')
const token = readFileSync(process.env.SCHERFF_OTA_TOKEN_FILE ?? join(secretsDir, 'ota-admin-token'), 'utf8').trim()

export default defineConfig({
  build: reactNativeCli({ enableHermes: true, entryFile: 'index.ts' }),
  storage: hubStorage({ origin, token }),
  database: standaloneRepository({ baseUrl: `${origin}/ota/admin/hot-updater`, commonHeaders: { Authorization: `Bearer ${token}` } }),
  signing: { enabled: true, privateKeyPath: process.env.SCHERFF_OTA_SIGNING_KEY ?? join(secretsDir, 'ota-signing', 'private-key.pem') },
  platform: { android: { androidManifestPaths: [] } },
  updateStrategy: 'fingerprint',
  fingerprint: {
    extraSources: {
      android: [
        'android/app/src/**',
        'android/app/build.gradle',
        'android/app/proguard-rules.pro',
        'android/build.gradle',
        'android/settings.gradle',
        'android/gradle.properties',
        'android/gradle/wrapper/gradle-wrapper.properties',
        'patches/**',
      ],
    },
  },
})
