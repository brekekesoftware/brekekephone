import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect, useState } from 'react'
import type { TouchableOpacityProps } from 'react-native'
import { Platform, ScrollView, StyleSheet, Text } from 'react-native'

import type { PbxBook } from '#/brekekejs'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ctx } from '#/stores/ctx'
import { themed } from '#/stores/themeStore'

// design .sugg: a card right under the Phonebook field, the typed part marked
const getCss = themed(t =>
  StyleSheet.create({
    List: {
      // Android takes no tap outside the parent's box: there the list pushes the fields down
      ...(Platform.OS === 'android'
        ? {}
        : { position: 'absolute', left: 0, right: 0, top: '100%' }),
      marginTop: 4,
      maxHeight: 220,
      paddingHorizontal: 12,
      borderRadius: t.radius,
      borderWidth: 1,
      borderColor: t.lineStrong,
      backgroundColor: t.cardBg,
      zIndex: 1,
      elevation: 4,
    },
    Item: { justifyContent: 'center', minHeight: 44 },
    ItemLine: {
      borderTopWidth: 1,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
    },
    Text: { color: t.text, fontSize: 16, lineHeight: 22 },
    Mark: { color: t.action, fontWeight: '700' },
  }),
)

export const PhonebookAutoComplete: FC<
  Partial<{
    style?: TouchableOpacityProps['style']
    value: string
    onPressItem(item: PbxBook): void
  }>
> = observer(p0 => {
  const { value, onPressItem } = p0
  // the picked name: no list while it is the text in the field
  const [chosen, setChosen] = useState<string>()
  const css = getCss()

  // a field opened again must not show names from before
  useEffect(() => () => ctx.contact.clearPbxBooks(), [])
  useEffect(() => {
    ctx.contact.loadPbxBoook()
    setChosen(c => (c === value ? c : undefined))
  }, [value])

  const getData = () => {
    if (!ctx.contact.pbxBooks.length) {
      return []
    }
    if (!value) {
      return [...ctx.contact.pbxBooks]
    }
    const result = ctx.contact.pbxBooks.filter(item =>
      // make same web search
      item.phonebook.toLowerCase().startsWith(value.toLowerCase()),
    )
    if (
      !result.length ||
      (result.length === 1 && value === result[0].phonebook)
    ) {
      return []
    }
    return result
  }
  // A to Z like board contacts-pb-suggest (the PBX gives no order)
  const result = [...getData()].sort((a, b) =>
    a.phonebook.localeCompare(b.phonebook),
  )

  if (!result.length || (chosen !== undefined && chosen === value)) {
    return null
  }
  const n = value?.length || 0
  return (
    <ScrollView style={css.List} keyboardShouldPersistTaps='always'>
      {result.map((item, index) => (
        <RnTouchableOpacity
          key={index}
          style={[css.Item, index > 0 && css.ItemLine]}
          onPress={() => {
            setChosen(item.phonebook)
            onPressItem?.(item)
          }}
        >
          <RnText singleLine style={css.Text}>
            <Text style={css.Mark}>{item.phonebook.slice(0, n)}</Text>
            {item.phonebook.slice(n)}
          </RnText>
        </RnTouchableOpacity>
      ))}
    </ScrollView>
  )
})
