import { PermissionsAndroid } from 'react-native'
import { audioForm, createRecorder, nativeRecorder } from '../recorder.native'

function setup(granted = true) {
  const native = {
    start: jest.fn().mockResolvedValue('/cache/voice.m4a'),
    stop: jest.fn().mockResolvedValue({ uri: 'file:///cache/voice.m4a', durationMs: 2500 }),
    cancel: jest.fn().mockResolvedValue(undefined),
  }
  const requestMicrophone = jest.fn().mockResolvedValue(granted)
  return { native, requestMicrophone, recorder: createRecorder({ native, requestMicrophone }) }
}

describe('native recorder', () => {
  it('answers denied without recording when the microphone permission is refused', async () => {
    const { recorder, native } = setup(false)
    await expect(recorder.start()).resolves.toBe('denied')
    expect(native.start).not.toHaveBeenCalled()
  })

  it('answers denied when the native recorder fails to start', async () => {
    const { recorder, native } = setup()
    native.start.mockRejectedValue(new Error('busy'))
    await expect(recorder.start()).resolves.toBe('denied')
  })

  it('returns an m4a audio with the duration and file uri from the native recorder', async () => {
    const { recorder } = setup()
    await expect(recorder.start()).resolves.toBe('ok')
    await expect(recorder.stop()).resolves.toEqual({ name: 'voice.m4a', type: 'audio/mp4', durationMs: 2500, uri: 'file:///cache/voice.m4a' })
  })

  it('rejects stop when nothing is recording', async () => {
    const { recorder } = setup()
    await expect(recorder.stop()).rejects.toThrow('not recording')
  })

  it('passes a too short recording rejection through to the caller', async () => {
    const { recorder, native } = setup()
    native.stop.mockRejectedValue(new Error('too short'))
    await recorder.start()
    await expect(recorder.stop()).rejects.toThrow('too short')
    await expect(recorder.stop()).rejects.toThrow('not recording')
  })

  it('cancel stops the native recorder once and a later stop rejects', async () => {
    const { recorder, native } = setup()
    await recorder.start()
    recorder.cancel()
    recorder.cancel()
    expect(native.cancel).toHaveBeenCalledTimes(1)
    await expect(recorder.stop()).rejects.toThrow('not recording')
  })

  it('asks the runtime microphone permission', async () => {
    const request = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('denied')
    await expect(nativeRecorder().start()).resolves.toBe('denied')
    expect(request).toHaveBeenCalledWith('android.permission.RECORD_AUDIO')
  })

  it('builds an upload form with the file reference', () => {
    const append = jest.spyOn(FormData.prototype, 'append')
    audioForm({ name: 'voice.m4a', type: 'audio/mp4', durationMs: 1, uri: 'file:///a.mp4' })
    expect(append).toHaveBeenCalledWith('file', { uri: 'file:///a.mp4', name: 'voice.m4a', type: 'audio/mp4' })
    append.mockRestore()
  })
})
