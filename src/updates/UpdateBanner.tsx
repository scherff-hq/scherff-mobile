import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { tokens } from '@scherff/ui'
import { INSTALL_RESULT_TIMEOUT_MS } from '../config'
import { localeIdentifier } from '../app/device'
import { applyApk, checkApk, failureDetail } from './apk'
import type { ApkDeps, ApkInfo } from './apk'

const TEXT = {
  tr: {
    title: 'Yeni sürüm hazır',
    action: 'Güncelle',
    busy: 'İndiriliyor',
    failed: 'Güncelleme başarısız, tekrar dene',
    noResult: 'yükleyiciden yanıt gelmedi',
  },
  en: { title: 'A new version is ready', action: 'Update', busy: 'Downloading', failed: 'Update failed, try again', noResult: 'no answer from the installer' },
}

const CARD_GAP = 8
const CARD_PAD = 12
const CARD_RADIUS = 12
const BUTTON_RADIUS = 8

type Phase = 'ready' | 'busy' | 'failed'

export function UpdateBanner({ deps, checks }: { deps: ApkDeps; checks: number }): React.JSX.Element | null {
  const [info, setInfo] = useState<ApkInfo>()
  const [phase, setPhase] = useState<Phase>('ready')
  const [detail, setDetail] = useState('')
  const [installing, setInstalling] = useState(false)
  const insets = useSafeAreaInsets()
  const text = (localeIdentifier() ?? 'en').toLowerCase().startsWith('tr') ? TEXT.tr : TEXT.en
  useEffect(() => {
    void checkApk(deps).then(setInfo)
  }, [deps, checks])
  useEffect(
    () =>
      deps.onInstallResult((result) => {
        const failure = failureDetail(result)
        setInstalling(false)
        setDetail(failure ?? '')
        setPhase(failure === undefined ? 'ready' : 'failed')
      }),
    [deps],
  )
  useEffect(() => {
    if (!installing) return undefined
    const timer = setTimeout(() => {
      setDetail(text.noResult)
      setPhase('failed')
      setInstalling(false)
    }, INSTALL_RESULT_TIMEOUT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [installing, text.noResult])
  if (info === undefined) return null
  const label = phase === 'busy' ? text.busy : phase === 'failed' ? text.failed : text.action
  return (
    <View style={[styles.card, { top: insets.top + CARD_GAP }]}>
      <Text style={styles.title}>{phase === 'failed' && detail !== '' ? `${text.failed}: ${detail}` : `${text.title} (${info.versionName})`}</Text>
      <Pressable
        disabled={phase === 'busy'}
        onPress={() => {
          setPhase('busy')
          setDetail('')
          applyApk(deps, info).then(
            () => {
              setInstalling(true)
            },
            (error: unknown) => {
              setDetail(error instanceof Error ? error.message : '')
              setPhase('failed')
            },
          )
        }}
        style={styles.button}
      >
        <Text style={styles.label}>{label}</Text>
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
  title: { flex: 1, color: tokens.color.text, fontSize: tokens.font.size },
  button: { paddingHorizontal: CARD_PAD, paddingVertical: CARD_GAP, borderRadius: BUTTON_RADIUS, backgroundColor: tokens.color.accent },
  label: { color: tokens.color.onAccent, fontSize: tokens.font.size, fontWeight: '600' },
})
