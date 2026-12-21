import { NativeModules, PermissionsAndroid, Platform } from 'react-native'
import type { Permission } from 'react-native'
import type { Gallery, GalleryAccess, GalleryItem, PickedFile } from '@scherff/ui'

export interface GalleryNative {
  recent(offset: number, limit: number): Promise<GalleryItem[]>
  pick(): Promise<PickedFile[]>
  capture(): Promise<PickedFile | null>
}

const MEDIA_PERMISSIONS_SDK = 33
const PARTIAL_ACCESS_SDK = 34

function mediaPermissions(sdk: number): Permission[] {
  if (sdk < MEDIA_PERMISSIONS_SDK) return [PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE]
  const media = [PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES, PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO]
  return sdk < PARTIAL_ACCESS_SDK ? media : [...media, PermissionsAndroid.PERMISSIONS.READ_MEDIA_VISUAL_USER_SELECTED]
}

export async function requestMedia(sdk: number): Promise<GalleryAccess> {
  const result = await PermissionsAndroid.requestMultiple(mediaPermissions(sdk))
  const granted = (permission: Permission): boolean => result[permission] === PermissionsAndroid.RESULTS.GRANTED
  if (sdk < MEDIA_PERMISSIONS_SDK) return granted(PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE) ? 'all' : 'denied'
  const images = granted(PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES)
  const videos = granted(PermissionsAndroid.PERMISSIONS.READ_MEDIA_VIDEO)
  if (images && videos) return 'all'
  return images || videos || granted(PermissionsAndroid.PERMISSIONS.READ_MEDIA_VISUAL_USER_SELECTED) ? 'some' : 'denied'
}

async function requestCamera(): Promise<boolean> {
  return (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA)) === PermissionsAndroid.RESULTS.GRANTED
}

export function createGallery(native: GalleryNative, sdk: number): Gallery {
  return {
    access: () => requestMedia(sdk),
    recent: (offset, limit) => native.recent(offset, limit),
    pick: () => native.pick(),
    capture: async () => ((await requestCamera()) ? ((await native.capture()) ?? undefined) : 'denied'),
  }
}

export function nativeGallery(): Gallery | undefined {
  const native = (NativeModules as { Gallery?: GalleryNative }).Gallery
  return native === undefined ? undefined : createGallery(native, Number(Platform.Version))
}
