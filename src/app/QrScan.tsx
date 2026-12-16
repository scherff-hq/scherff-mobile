import { ui } from '@scherff/client'
import { tokens } from '@scherff/ui'
import { useEffect, useState } from 'react'
import { BackHandler, PermissionsAndroid, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { Camera, useCameraDevice } from 'react-native-vision-camera'
import { useBarcodeScannerOutput } from 'react-native-vision-camera-barcode-scanner'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

type Access = 'asking' | 'granted' | 'denied'

const FORMATS: ['qr-code'] = ['qr-code']
const FRAME_SHARE = 0.78
const FRAME_MAX = 360

function Scanner({ onCode }: { onCode: (text: string) => void }): React.JSX.Element | null {
  const device = useCameraDevice('back')
  const [torch, setTorch] = useState(false)
  const { width } = useWindowDimensions()
  const side = Math.min(width * FRAME_SHARE, FRAME_MAX)
  const output = useBarcodeScannerOutput({
    barcodeFormats: FORMATS,
    outputResolution: 'full',
    onBarcodeScanned: (codes) => {
      const value = codes.find((code) => code.rawValue !== undefined)?.rawValue
      if (value !== undefined) onCode(value)
    },
    onError: () => undefined,
  })
  if (device === undefined) return null
  return (
    <View style={styles.camera} testID="qr-camera">
      <Camera device={device} enableNativeTapToFocusGesture isActive outputs={[output]} style={StyleSheet.absoluteFill} torchMode={torch ? 'on' : 'off'} />
      <View pointerEvents="none" style={styles.frameHolder}>
        <View style={[styles.frame, { width: side, height: side }]} testID="qr-frame" />
      </View>
      {device.hasTorch ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setTorch((on) => !on)
          }}
          style={[styles.torch, torch ? styles.torchOn : null]}
          testID="qr-torch"
        >
          <Text style={styles.torchLabel}>{'\u2600'}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

export function QrScan({ onCode, onClose }: { onCode: (text: string) => boolean; onClose: () => void }): React.JSX.Element {
  const insets = useSafeAreaInsets()
  const [access, setAccess] = useState<Access>('asking')
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    let live = true
    void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).then((result) => {
      if (live) setAccess(result === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied')
    })
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose()
      return true
    })
    return () => {
      subscription.remove()
    }
  }, [onClose])
  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]} testID="qr-scan">
      {access === 'granted' ? (
        <Scanner
          onCode={(text) => {
            setRefused(!onCode(text))
          }}
        />
      ) : null}
      <View style={styles.overlay}>
        <Text style={styles.text}>{access === 'denied' ? ui('app.scan_denied') : refused ? ui('app.scan_not_link') : ui('app.scan_hint')}</Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.close} testID="qr-close">
          <Text style={styles.closeLabel}>{ui('app.scan_close')}</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: tokens.color.bg },
  camera: { flex: 1 },
  frameHolder: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { borderWidth: 3, borderColor: '#ffffff', borderRadius: 16 },
  torch: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  torchOn: { backgroundColor: '#f5c518' },
  torchLabel: { color: '#ffffff', fontSize: 22 },
  overlay: { padding: 20, gap: 16, alignItems: 'center' },
  text: { color: tokens.color.text, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  close: {
    minHeight: 48,
    minWidth: 120,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: tokens.color.field,
  },
  closeLabel: { color: tokens.color.text, fontSize: 16 },
})
