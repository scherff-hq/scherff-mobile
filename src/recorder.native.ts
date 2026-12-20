import { PermissionsAndroid } from 'react-native'
import { unlink } from '@dr.pogodin/react-native-fs'
import AudioRecorderPlayer, { AudioEncoderAndroidType, AudioSourceAndroidType, OutputFormatAndroidType } from 'react-native-audio-recorder-player'
import type { RecordedAudio } from '@scherff/client'
import type { UiHost } from '@scherff/ui'

type VoiceRecorder = NonNullable<UiHost['recorder']>

export interface RecorderDeps {
  player: Pick<typeof AudioRecorderPlayer, 'startRecorder' | 'stopRecorder'>
  requestMicrophone: () => Promise<boolean>
  now: () => number
  remove: (uri: string) => Promise<void>
}

const SETTINGS = {
  AudioSourceAndroid: AudioSourceAndroidType.MIC,
  OutputFormatAndroid: OutputFormatAndroidType.MPEG_4,
  AudioEncoderAndroid: AudioEncoderAndroidType.AAC,
  AudioChannels: 1,
  AudioSamplingRate: 16000,
  AudioEncodingBitRate: 32000,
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
  let startedAt: number | undefined
  let last: string | undefined
  const discard = async (): Promise<void> => {
    const old = last
    last = undefined
    if (old !== undefined) await deps.remove(old).catch(() => undefined)
  }
  return {
    async start() {
      if (!(await deps.requestMicrophone())) return 'denied'
      await discard()
      try {
        await deps.player.startRecorder(undefined, SETTINGS)
      } catch {
        return 'denied'
      }
      startedAt = deps.now()
      return 'ok'
    },
    async stop() {
      const began = startedAt
      startedAt = undefined
      if (began === undefined) throw new Error('not recording')
      const durationMs = deps.now() - began
      const uri = await deps.player.stopRecorder()
      last = uri
      return { name: 'voice.m4a', type: 'audio/mp4', durationMs, uri }
    },
    cancel() {
      if (startedAt === undefined) return
      startedAt = undefined
      deps.player
        .stopRecorder()
        .then((uri) => {
          last = uri
        })
        .catch(() => undefined)
    },
  }
}

function remove(uri: string): Promise<void> {
  return unlink(uri.replace(/^file:\/\//, ''))
}

export function nativeRecorder(): VoiceRecorder {
  return createRecorder({ player: AudioRecorderPlayer, requestMicrophone, now: Date.now, remove })
}
