import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(__dirname, '..', '..')
const MANIFEST = readFileSync(join(ROOT, 'android/app/src/main/AndroidManifest.xml'), 'utf8')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : sources(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

function used(pattern: RegExp): boolean {
  return [join(ROOT, 'src'), join(ROOT, 'core/packages/ui/src')].some((dir) => sources(dir).some((file) => pattern.test(readFileSync(file, 'utf8'))))
}

function declared(permission: string): boolean {
  return new RegExp(`<uses-permission android:name="android\\.permission\\.${permission}"( android:maxSdkVersion="\\d+")? />`).test(MANIFEST)
}

describe('android manifest', () => {
  it('declares the internet permission', () => {
    expect(declared('INTERNET')).toBe(true)
  })

  it('declares the vibrate permission because the shared UI vibrates on a long press', () => {
    expect(used(/\bVibration\.vibrate\b/)).toBe(true)
    expect(declared('VIBRATE')).toBe(true)
  })

  it('offers the app in the share menu for one or several items of any kind', () => {
    const filter = MANIFEST.split('<intent-filter>').find((part) => part.includes('android.intent.action.SEND"'))
    expect(filter).toContain('android.intent.action.SEND_MULTIPLE')
    expect(filter).toContain('android.intent.category.DEFAULT')
    expect(filter).toContain('android:mimeType="*/*"')
  })

  it('declares the permissions behind every permission request the code makes', () => {
    const wanted = [
      ...new Set(
        sources(join(ROOT, 'src'))
          .concat(sources(join(ROOT, 'core/packages/ui/src')))
          .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/PermissionsAndroid\.PERMISSIONS\.([A-Z_]+)/g)].map((match) => match[1] ?? '')),
      ),
    ]
    expect(wanted.filter((permission) => !declared(permission))).toEqual([])
  })
})

describe('firebase configuration', () => {
  const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')

  it('keeps google-services.json out of git and removes it again after every remote build', () => {
    expect(read('.gitignore')).toContain('android/app/google-services.json')
    expect(read('scripts/remote-build.sh')).toMatch(/trap '[^']*android\/app\/google-services\.json[^']*' EXIT/)
    expect(read('scripts/build-on-box.sh')).toContain("--exclude 'android/app/google-services.json'")
  })

  it('registers the messaging service and the notification link in the manifest', () => {
    expect(MANIFEST).toContain('android:name=".ScherffMessagingService"')
    expect(MANIFEST).toContain('com.google.firebase.MESSAGING_EVENT')
    expect(MANIFEST).toContain('android:scheme="scherff" android:host="chat"')
  })
})
