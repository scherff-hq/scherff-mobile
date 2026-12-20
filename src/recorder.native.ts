import { NativeModules, PermissionsAndroid } from 'react-native'
import type { RecordedAudio } from '@scherff/client'
import type { UiHost } from '@scherff/ui'

type VoiceRecorder = NonNullable<UiHost['recorder']>

export interface VoiceRecorderNative {
  start(): Promise<string>
  stop(): Promise<{ uri: string; durationMs: number }>
  cancel(): Promise<void>
}

export interface RecorderDeps {
  native: VoiceRecorderNative
  requestMicrophone: () => Promise<boolean>
}

async function requestMicrophone(): Promise<boolean> {
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)
  return result === PermissionsAndroid.RESULTS.GRANTED
}

export function audioForm(audio: RecordedAudio): FormData {
  const form = new FormData()
  form.append('file', { uri: audio.uri, name: audio.name, type: audio.type } as unknown as Blob)
  return form
}

export function createRecorder(deps: RecorderDeps): VoiceRecorder {
  let recording = false
  return {
    async start() {
      if (!(await deps.requestMicrophone())) return 'denied'
      try {
        await deps.native.start()
      } catch {
        return 'denied'
      }
      recording = true
      return 'ok'
    },
    async stop() {
      if (!recording) throw new Error('not recording')
      recording = false
      const { uri, durationMs } = await deps.native.stop()
      return { name: 'voice.m4a', type: 'audio/mp4', durationMs, uri }
    },
    cancel() {
      if (!recording) return
      recording = false
      deps.native.cancel().catch(() => undefined)
    },
  }
}

export function nativeRecorder(): VoiceRecorder {
  const native = (NativeModules as { VoiceRecorder?: VoiceRecorderNative }).VoiceRecorder
  const missing = (): Promise<never> => Promise.reject(new Error('voice recorder is not available'))
  return createRecorder({ native: native ?? { start: missing, stop: missing, cancel: missing }, requestMicrophone })
}
