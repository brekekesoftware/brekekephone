import { observer } from 'mobx-react'
import type { ViewStyle } from 'react-native'
import { StyleSheet, View } from 'react-native'

import { mdiAccount, mdiAccountGroup } from '#/assets/icons'
import { RnIcon, RnImage, RnText } from '#/components/Rn'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'
import { maxScale } from '#/utils/largeFontRules'
import { isNumberName, monogram } from '#/utils/monogram'
import { realAvatar } from '#/utils/realAvatar'

// design ai.html .peer .av: a 2rem round face; no photo = initials on the surface colour;
// a group = the group icon in the action colour (design .prow.grp .av)
const getCss = themed(t =>
  StyleSheet.create({
    Av: {
      width: 32,
      height: 32,
      borderRadius: 16,
      marginRight: 8,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    AvImage: { width: 32, height: 32 },
    AvText: { color: t.text2, fontSize: 12, fontWeight: '600' },
  }),
)

export const PeerAvatar = observer(
  (p: {
    name: string
    avatar?: string
    group?: boolean
    // a face drawn as an icon in the action colour (web chat: the globe, like WebchatItem)
    icon?: string
    size?: number
    style?: ViewStyle
  }) => {
    const css = getCss()
    // size 40 = the design's .notify / .prow face (1rem gap after it)
    const big = p.size
      ? {
          width: p.size,
          height: p.size,
          borderRadius: p.size / 2,
          marginRight: 12,
        }
      : null
    // the UC server's grey 'no image' photo shows as initials, like the colleague rows
    const url = realAvatar(p.avatar)
    return (
      <View style={[css.Av, big, p.style]}>
        {p.icon ? (
          <RnIcon path={p.icon} color={ctx.theme.t.action} size={20} />
        ) : p.group ? (
          <RnIcon path={mdiAccountGroup} color={ctx.theme.t.action} size={20} />
        ) : url ? (
          <RnImage
            source={{ uri: url }}
            style={[css.AvImage, big && { width: p.size, height: p.size }]}
          />
        ) : isNumberName(p.name) ? (
          <RnIcon
            path={mdiAccount}
            color={ctx.theme.t.text2}
            // the 80 pt call face (iPhone: an 18 pt icon looked lost)
            size={p.size && p.size >= 64 ? 40 : 18}
          />
        ) : (
          <RnText
            maxFontSizeMultiplier={maxScale.avatar}
            style={[
              css.AvText,
              // design .faces .av: 1.5rem initials on the 5rem call face
              !!p.size && p.size >= 64 && { fontSize: 24, lineHeight: 30 },
            ]}
          >
            {monogram(p.name)}
          </RnText>
        )}
      </View>
    )
  },
)
