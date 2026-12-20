import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ALLOWED = [
  '@scherff/client',
  '@scherff/sdk/browser',
  'react',
  'react-native',
  '@scherff/ui',
  'react-native-safe-area-context',
  'react-native-keychain',
  '@react-native-async-storage/async-storage',
  '@react-native-documents/picker',
  '@dr.pogodin/react-native-fs',
  'react-native-vision-camera',
  'react-native-webview',
  'react-native-vision-camera-barcode-scanner',
  '@hot-updater/react-native',
  'react-native-audio-recorder-player',
]
const SRC = join(__dirname, '..')
const IMPORT = /(?:from|import)\s+['"]([^'"]+)['"]/g

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

describe('imports under src', () => {
  it('only reach listed packages or relative files', () => {
    const offenders = sources(SRC).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(IMPORT)]
        .map((match) => match[1] ?? '')
        .filter((spec) => !spec.startsWith('.') && !ALLOWED.includes(spec))
        .map((spec) => `${file}: ${spec}`),
    )
    expect(offenders).toEqual([])
  })

  it('rejects the core packages that are not allowed', () => {
    const sample = `import { x } from '@scherff/core'\nimport y from '@scherff/adapter-web'\nimport z from 'react-native-web'\nimport k from '@scherff/client/schemas'`
    const specs = [...sample.matchAll(IMPORT)].map((match) => match[1] ?? '')
    expect(specs.filter((spec) => !ALLOWED.includes(spec))).toHaveLength(4)
  })
})
