import { useMemo, useState, useSyncExternalStore } from 'react'
import { StyleSheet, View } from 'react-native'
import { setUiLocale } from '@scherff/client'
import { ConfirmScreen, OutdatedScreen, PairScreen, RevokedScreen, ScherffApp, systemLocale, tokens } from '@scherff/ui'
import type { AppDeps, UiHost } from '@scherff/ui'
import { omitCredentials } from './app/fetcher'
import { QrScan } from './app/QrScan'
import type { Manager, ManagerView } from './app/manager'
import { localeIdentifier } from './app/device'
import { createPhoneHost } from './host.native'
import { hubName } from './hub/address'
import { permissionDeps, resetNativePush } from './push/native'
import { PushPermission } from './push/PushPermission'
import { bindSession } from './push/session'
import { UpdateBanner } from './updates/UpdateBanner'
import { updateBase } from './updates/base'
import { apkDeps } from './updates/native'
import { useResumeCount } from './updates/useResumeCount'
import type { Mirror } from './storage/mirror'

export interface Ready {
  manager: Manager
  mirror: Mirror
}

function Connected({ ready, view }: { ready: Ready; view: ManagerView }): React.JSX.Element | null {
  const { manager, mirror } = ready
  const { credentials } = view
  const deps = useMemo<AppDeps>(() => {
    const language = localeIdentifier()
    return { fetch: omitCredentials(fetch), onSession: bindSession, ...(language === undefined ? {} : { language }) }
  }, [])
  const host = useMemo<UiHost | undefined>(
    () =>
      credentials === undefined
        ? undefined
        : createPhoneHost({
            credentials,
            mirror,
            fetch: omitCredentials(fetch),
            socket: WebSocket as unknown as Parameters<typeof createPhoneHost>[0]['socket'],
            pairAgain: () => {
              manager.pairAgain()
            },
            onOutdated: () => {
              manager.outdated()
            },
            onUnauthorized: () => {
              void resetNativePush()
              manager.revoked()
            },
            onLoggedOut: () => {
              void resetNativePush()
              manager.loggedOut()
            },
          }),
    [credentials, mirror, manager],
  )
  const permission = useMemo(() => permissionDeps(), [])
  if (host === undefined) return null
  return (
    <>
      <ScherffApp key={view.generation} host={host} deps={deps} />
      {permission === undefined ? null : <PushPermission deps={permission} />}
    </>
  )
}

function Pairing({ manager }: { manager: Manager }): React.JSX.Element {
  const [scanning, setScanning] = useState(false)
  return (
    <>
      <PairScreen
        onSubmit={(text) => manager.submit(text)}
        onScan={() => {
          setScanning(true)
        }}
      />
      {scanning ? (
        <QrScan
          onCode={(text) => {
            const accepted = manager.submit(text)
            if (accepted) setScanning(false)
            return accepted
          }}
          onClose={() => {
            setScanning(false)
          }}
        />
      ) : null}
    </>
  )
}

function Screen({ ready, view }: { ready: Ready; view: ManagerView }): React.JSX.Element | null {
  const { manager } = ready
  if (view.status === 'loading') return null
  if (view.status === 'connected') return <Connected ready={ready} view={view} />
  setUiLocale(systemLocale(localeIdentifier()))
  if (view.status === 'revoked')
    return (
      <RevokedScreen
        onPairAgain={() => {
          manager.pairAgain()
        }}
      />
    )
  if (view.status === 'outdated')
    return (
      <OutdatedScreen
        onLogout={() => {
          void manager.logout()
        }}
      />
    )
  return <Pairing manager={manager} />
}

export function Root({ ready }: { ready: Ready }): React.JSX.Element {
  const { manager } = ready
  const checks = useResumeCount()
  const view = useSyncExternalStore(manager.subscribe, manager.view)
  const base = updateBase(view.credentials?.hub)
  const deps = useMemo(() => (base === undefined ? undefined : apkDeps(base)), [base])
  return (
    <View style={styles.root}>
      <Screen ready={ready} view={view} />
      {deps === undefined ? null : <UpdateBanner deps={deps} checks={checks} />}
      <ConfirmScreen
        view={{
          pending: view.pending === undefined ? undefined : { hub: hubName(view.pending.hub) },
          badLink: view.badLink,
          current: view.status === 'connected' && view.hub !== undefined ? hubName(view.hub) : undefined,
          error: view.error,
          working: view.working,
        }}
        onConfirm={() => {
          void manager.confirm()
        }}
        onCancel={() => {
          manager.cancel()
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.color.bg },
})
