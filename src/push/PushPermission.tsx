import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { tokens } from '@scherff/ui'
import { localeIdentifier } from '../app/device'
import { useResumeCount } from '../updates/useResumeCount'
import type { PermissionDeps } from './permission'

const TEXT = {
  tr: {
    denied: 'Bildirim izni kapalı, yeni mesajlar telefona bildirim olarak gelmez',
    open: 'Ayarları aç',
  },
  en: {
    denied: 'Notifications are turned off, new messages will not reach this phone',
    open: 'Open settings',
  },
}

const CARD_GAP = 8
const CARD_PAD = 12
const CARD_RADIUS = 12
const BUTTON_RADIUS = 8

export function PushPermission({ deps }: { deps: PermissionDeps }): React.JSX.Element | null {
  const [allowed, setAllowed] = useState<boolean>()
  const checks = useResumeCount()
  const insets = useSafeAreaInsets()
  const text = (localeIdentifier() ?? 'en').toLowerCase().startsWith('tr') ? TEXT.tr : TEXT.en
  useEffect(() => {
    let current = true
    void deps.allowed().then((value) => {
      if (current) setAllowed(value)
    })
    return () => {
      current = false
    }
  }, [deps, checks])
  if (allowed !== false) return null
  return (
    <View style={[styles.card, { bottom: insets.bottom + CARD_GAP }]} testID="push-permission">
      <View style={styles.body}>
        <Text style={styles.title}>{text.denied}</Text>
      </View>
      <Pressable testID="push-permission-open" onPress={() => void deps.openSettings()} style={styles.button}>
        <Text style={styles.label}>{text.open}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: CARD_PAD,
    right: CARD_PAD,
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: CARD_PAD,
    padding: CARD_PAD,
    borderRadius: CARD_RADIUS,
    backgroundColor: tokens.color.panel,
    borderWidth: 1,
    borderColor: tokens.color.rule,
  },
  body: { flex: 1, gap: 2 },
  title: { color: tokens.color.text, fontSize: tokens.font.size },
  button: { paddingHorizontal: CARD_PAD, paddingVertical: CARD_GAP, borderRadius: BUTTON_RADIUS, backgroundColor: tokens.color.accent },
  label: { color: tokens.color.onAccent, fontSize: tokens.font.size, fontWeight: '600' },
})
