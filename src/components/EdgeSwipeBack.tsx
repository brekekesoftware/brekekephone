import type { FC } from 'react'
import { useMemo, useRef } from 'react'
import { PanResponder, StyleSheet, View } from 'react-native'

const css = StyleSheet.create({
  // inside the page's 16 pt side space, so no field or button lies under it
  Edge: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 16 },
})

// The iPhone way back for a page whose design has no back link
export const EdgeSwipeBack: FC<{ onBack: () => void }> = ({ onBack }) => {
  const back = useRef(onBack)
  back.current = onBack
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
          if (g.dx > 60 && g.dx > Math.abs(g.dy)) {
            back.current()
          }
        },
      }),
    [],
  )
  return <View style={css.Edge} {...pan.panHandlers} />
}
