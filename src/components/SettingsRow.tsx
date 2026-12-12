import { observer } from 'mobx-react'
import { StyleSheet } from 'react-native'

import { mdiChevronRight } from '#/assets/icons'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { themed } from '#/stores/themeStore'

// the design's settings row (.setrow) and section title (.sect)
const getCss = themed(t =>
  StyleSheet.create({
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      marginTop: 12,
      marginHorizontal: 16,
      paddingLeft: 12,
      paddingRight: 10,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Label: {
      flex: 1,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '500',
    },
    Value: { marginLeft: 8, color: t.text2, fontSize: 14 },
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginRight: 8 },
    Chevron: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', marginLeft: 8 },
    // design .sect: Wa Modern rules it like a day header
    Section: {
      marginHorizontal: t.dayRule ? 16 : 0,
      paddingTop: 16,
      paddingHorizontal: t.dayRule ? 0 : 16,
      borderBottomWidth: t.dayRule ? 1 : 0,
      borderColor: t.text,
      paddingBottom: 4,
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    Muted: { color: t.text3 },
  }),
)

export const SettingsRow = observer(
  (p: {
    label: string
    onPress: () => void
    value?: string
    icon?: string
  }) => {
    const css = getCss()
    return (
      <RnTouchableOpacity onPress={p.onPress} style={css.Row}>
        {p.icon && (
          <RnIcon
            color={css.Muted.color}
            path={p.icon}
            size={24}
            style={css.Icon}
          />
        )}
        <RnText singleLine style={css.Label}>
          {p.label}
        </RnText>
        {!!p.value && (
          <RnText singleLine style={css.Value}>
            {p.value}
          </RnText>
        )}
        <RnIcon
          color={css.Muted.color}
          path={mdiChevronRight}
          size={24}
          style={css.Chevron}
        />
      </RnTouchableOpacity>
    )
  },
)

export const SettingsSection = observer((p: { title: string }) => (
  <RnText subTitle style={getCss().Section}>
    {p.title}
  </RnText>
))
