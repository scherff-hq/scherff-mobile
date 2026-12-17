import { useEffect, useState, useSyncExternalStore } from 'react'
import { AppState, StatusBar, StyleSheet, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { tokens } from '@scherff/ui'
import { createRealManager } from './app/wiring'
import type { Manager } from './app/manager'
import { listen } from './listen'
import { chatOpener } from './push/open'
import { updateBase } from './updates/base'
import { stageBundle } from './updates/native'
import { watchResume } from './updates/watch'
import { Root } from './Root'
import type { Ready } from './Root'

function BundleUpdates({ manager }: { manager: Manager }): null {
  const view = useSyncExternalStore(manager.subscribe, manager.view)
  const base = updateBase(view.credentials?.hub)
  useEffect(
    () =>
      watchResume(async () => {
        await stageBundle(base)
      }, AppState),
    [base],
  )
  return null
}

export function App(): React.JSX.Element {
  const [ready, setReady] = useState<Ready>()
  useEffect(() => {
    void createRealManager().then(setReady)
  }, [])
  useEffect(
    () =>
      ready === undefined
        ? undefined
        : listen(ready.manager, (conversationId) => {
            chatOpener.request(conversationId)
          }),
    [ready],
  )
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      {ready === undefined ? <View style={styles.root} /> : <Root ready={ready} />}
      {ready === undefined ? null : <BundleUpdates manager={ready.manager} />}
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.color.bg },
})
