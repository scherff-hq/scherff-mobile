import { PermissionsAndroid } from 'react-native'
import { audioForm, createRecorder, nativeRecorder } from '../recorder.native'

jest.mock('@dr.pogodin/react-native-fs', () => ({ unlink: jest.fn(() => Promise.resolve()) }))

function setup(granted = true) {
  const player = { startRecorder: jest.fn().mockResolvedValue('file:///x'), stopRecorder: jest.fn().mockResolvedValue('file:///data/voice-1.mp4') }
  const requestMicrophone = jest.fn().mockResolvedValue(granted)
  const times = [1000, 3500]
  const now = jest.fn(() => times.shift() ?? 0)
  const remove = jest.fn().mockResolvedValue(undefined)
  return { player, requestMicrophone, remove, recorder: createRecorder({ player, requestMicrophone, now, remove }) }
}

describe('native recorder', () => {
  it('answers denied without recording when the microphone permission is refused', async () => {
    const { recorder, player } = setup(false)
    await expect(recorder.start()).resolves.toBe('denied')
    expect(player.startRecorder).not.toHaveBeenCalled()
  })

  it('answers denied when the platform recorder fails to start', async () => {
    const { recorder, player } = setup()
    player.startRecorder.mockRejectedValue(new Error('busy'))
    await expect(recorder.start()).resolves.toBe('denied')
  })

  it('records mono AAC in an mp4 container and returns an m4a audio with its duration', async () => {
    const { recorder, player } = setup()
    await expect(recorder.start()).resolves.toBe('ok')
    expect(player.startRecorder).toHaveBeenCalledWith(undefined, expect.objectContaining({ AudioChannels: 1, AudioEncoderAndroid: 3, OutputFormatAndroid: 2 }))
    await expect(recorder.stop()).resolves.toEqual({ name: 'voice.m4a', type: 'audio/mp4', durationMs: 2500, uri: 'file:///data/voice-1.mp4' })
  })

  it('rejects stop when nothing is recording', async () => {
    const { recorder } = setup()
    await expect(recorder.stop()).rejects.toThrow('not recording')
  })

  it('cancel stops the platform recorder once and a later stop rejects', async () => {
    const { recorder, player } = setup()
    await recorder.start()
    recorder.cancel()
    recorder.cancel()
    expect(player.stopRecorder).toHaveBeenCalledTimes(1)
    await expect(recorder.stop()).rejects.toThrow('not recording')
  })

  it('deletes the previous recording when a new one starts and keeps only the last', async () => {
    const { recorder, player, remove } = setup()
    await recorder.start()
    expect(remove).not.toHaveBeenCalled()
    await recorder.stop()
    player.stopRecorder.mockResolvedValue('file:///data/voice-2.mp4')
    await recorder.start()
    expect(remove).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledWith('file:///data/voice-1.mp4')
    await recorder.stop()
    await recorder.start()
    expect(remove).toHaveBeenLastCalledWith('file:///data/voice-2.mp4')
    expect(remove).toHaveBeenCalledTimes(2)
  })

  it('still starts when the old file cannot be deleted', async () => {
    const { recorder, remove } = setup()
    await recorder.start()
    await recorder.stop()
    remove.mockRejectedValue(new Error('gone'))
    await expect(recorder.start()).resolves.toBe('ok')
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
