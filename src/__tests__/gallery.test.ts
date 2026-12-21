import { PermissionsAndroid } from 'react-native'
import { createGallery, requestMedia } from '../gallery.native'

const IMAGES = 'android.permission.READ_MEDIA_IMAGES'
const VIDEO = 'android.permission.READ_MEDIA_VIDEO'
const CHOSEN = 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED'
const STORAGE = 'android.permission.READ_EXTERNAL_STORAGE'
const PHOTO = { uri: 'file:///cache/photo.jpg', name: 'photo.jpg', type: 'image/jpeg', size: 5 }

function answering(...granted: string[]) {
  return jest
    .spyOn(PermissionsAndroid, 'requestMultiple')
    .mockImplementation((asked) => Promise.resolve(Object.fromEntries(asked.map((name) => [name, granted.includes(name) ? 'granted' : 'denied'])) as never))
}

function native() {
  return { recent: jest.fn().mockResolvedValue([]), pick: jest.fn().mockResolvedValue([PHOTO]), capture: jest.fn().mockResolvedValue(PHOTO) }
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('phone gallery', () => {
  it('asks for the permissions the Android version knows', async () => {
    const request = answering()
    await requestMedia(32)
    await requestMedia(33)
    await requestMedia(36)
    expect(request.mock.calls.map(([asked]) => asked)).toEqual([[STORAGE], [IMAGES, VIDEO], [IMAGES, VIDEO, CHOSEN]])
  })

  it('tells full, partial and refused access apart', async () => {
    answering(STORAGE)
    expect(await requestMedia(32)).toBe('all')
    answering(IMAGES, VIDEO, CHOSEN)
    expect(await requestMedia(36)).toBe('all')
    answering(CHOSEN)
    expect(await requestMedia(36)).toBe('some')
    answering()
    expect(await requestMedia(36)).toBe('denied')
    expect(await requestMedia(32)).toBe('denied')
  })

  it('opens the camera only with permission and answers undefined when no photo was taken', async () => {
    const module = native()
    const gallery = createGallery(module, 36)
    const request = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('denied')
    expect(await gallery.capture()).toBe('denied')
    expect(module.capture).not.toHaveBeenCalled()
    request.mockResolvedValue('granted')
    expect(await gallery.capture()).toEqual(PHOTO)
    module.capture.mockResolvedValue(null)
    expect(await gallery.capture()).toBeUndefined()
  })

  it('passes paging and picking on to the native module', async () => {
    const module = native()
    const gallery = createGallery(module, 36)
    await gallery.recent(60, 60)
    expect(module.recent).toHaveBeenCalledWith(60, 60)
    expect(await gallery.pick()).toEqual([PHOTO])
  })
})
