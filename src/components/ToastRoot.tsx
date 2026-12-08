import { observer } from 'mobx-react'
import { useEffect, useRef } from 'react'
import { Animated, StyleSheet, View } from 'react-native'

import { mdiCheck } from '#/assets/icons'
import { RnIcon, RnText } from '#/components/Rn'
import { v } from '#/components/variables'
import { ctx } from '#/stores/ctx'
import type { ToastType } from '#/stores/toastStore'

const getBg = (type: ToastType) => {
  switch (type) {
    case 'error':
      return v.colors.danger
    case 'warning':
      return v.colors.warning
    default:
      return '#1f2328'
  }
}

const s = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 72,
    zIndex: 1000,
  },
  item: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginTop: 8,
    borderRadius: 8,
  },
  icon: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
  },
  text: {
    flexShrink: 1,
    marginLeft: 8,
    color: 'white',
    fontWeight: '600',
  },
  errorDetail: {
    width: '100%',
    fontSize: 12,
    color: 'white',
    marginTop: 2,
  },
})

const TOAST_DISPLAY_DURATION = 2700

const Item = observer(
  ({
    data,
    onEnd,
  }: {
    data: {
      id: string
      msg: string | undefined
      type: ToastType
      err?: Error
    }
    onEnd: () => void
  }) => {
    const fade = useRef(new Animated.Value(0)).current
    const y = useRef(new Animated.Value(0)).current

    useEffect(() => {
      Animated.timing(fade, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }).start()

      const timer = setTimeout(() => {
        Animated.timing(fade, {
          toValue: 0,
          duration: 500,
          useNativeDriver: true,
        }).start(onEnd)
      }, TOAST_DISPLAY_DURATION)

      return () => clearTimeout(timer)
    }, [fade, onEnd])

    const errorDetail = data.err?.message

    return (
      <Animated.View
        style={[
          s.item,
          {
            backgroundColor: getBg(data.type),
            opacity: fade,
            transform: [{ translateY: y }],
          },
        ]}
      >
        {data.type === 'success' && (
          <RnIcon path={mdiCheck} color='white' size={18} style={s.icon} />
        )}
        {data?.msg && (
          <RnText numberOfLines={1} ellipsizeMode='tail' style={s.text}>
            {data.msg}
          </RnText>
        )}
        {errorDetail && (
          <RnText numberOfLines={2} ellipsizeMode='tail' style={s.errorDetail}>
            {errorDetail}
          </RnText>
        )}
      </Animated.View>
    )
  },
)

export const ToastRoot = observer(() => (
  <View style={s.root}>
    {ctx.toast.items.map(t => (
      <Item key={t.id} data={t} onEnd={() => ctx.toast.hide(t.id)} />
    ))}
  </View>
))
