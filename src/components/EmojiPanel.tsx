import emojiRows from 'emoji-datasource/emoji.json'
import { observer } from 'mobx-react'
import type { FC } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { FlatList, Pressable, StyleSheet, View } from 'react-native'
import { initialWindowMetrics } from 'react-native-safe-area-context'

import {
  mdiCar,
  mdiClockOutline,
  mdiClose,
  mdiEmoticonOutline,
  mdiFoodApple,
  mdiHeartOutline,
  mdiLightbulbOutline,
  mdiMagnify,
  mdiPaw,
  mdiSoccer,
} from '#/assets/icons'
import { RnAsyncStorage, RnIcon, RnText, RnTextInput } from '#/components/Rn'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { themed } from '#/stores/themeStore'
import { addBackCloser } from '#/utils/backCloser'
import type { EmojiRow } from '#/utils/emojiPanel'
import {
  buildEmojiIndex,
  emojiColumns,
  emojiFirstTab,
  emojiTabs,
  pushRecent,
  searchEmoji,
} from '#/utils/emojiPanel'

// design-boards chat-emoji (screens/chat-more.html .emo, .ecats, .esect, .egrid)
const recentKey = 'emojiPanelRecent'
// the grid runs under the home bar, as far as the screen's edge
export const homeInset = initialWindowMetrics?.insets.bottom ?? 0
const tabIcons: Record<string, string> = {
  recent: mdiClockOutline,
  smileys: mdiEmoticonOutline,
  animals: mdiPaw,
  food: mdiFoodApple,
  activities: mdiSoccer,
  travel: mdiCar,
  objects: mdiLightbulbOutline,
  symbols: mdiHeartOutline,
}
const tabTitle = (k: string) =>
  ({
    recent: intl`Recent`,
    smileys: intl`Smileys & people`,
    animals: intl`Animals & nature`,
    food: intl`Food & drink`,
    activities: intl`Activities`,
    travel: intl`Travel & places`,
    objects: intl`Objects`,
    symbols: intl`Symbols`,
  })[k] || ''

let index: ReturnType<typeof buildEmojiIndex> | undefined
const getIndex = () =>
  (index = index || buildEmojiIndex(emojiRows as unknown as EmojiRow[]))

const getCss = themed(t =>
  StyleSheet.create({
    Panel: {
      flex: 1,
      marginBottom: -homeInset,
      paddingTop: 8,
      paddingHorizontal: 16,
    },
    // design chat-emoji-search: what was found starts 12 under the tabs
    Found: { marginTop: 12 },
    Search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      height: 36,
      paddingHorizontal: 12,
      borderRadius: t.radius,
      backgroundColor: t.surface,
    },
    Search__active: {
      backgroundColor: t.bg,
      borderWidth: 1,
      borderColor: t.action,
      paddingHorizontal: 11,
    },
    Icon: { flexGrow: 0, flexShrink: 0, flexBasis: 20, width: 20 },
    Input: {
      flex: 1,
      padding: 0,
      fontSize: 16,
      includeFontPadding: false,
      textAlignVertical: 'center',
      color: t.text,
      ...({ outlineWidth: 0 } as object),
    },
    Clear: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: t.text3,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Tabs: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 8,
    },
    Tab: {
      width: 36,
      height: 36,
      borderRadius: t.radius,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Tab__on: { backgroundColor: t.accentWeak },
    Title: {
      marginTop: 8,
      marginBottom: 4,
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '600',
      color: t.text3,
    },
    Cell: {
      width: `${100 / emojiColumns}%`,
      height: 36,
      marginBottom: 4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Emoji: { fontSize: 24, lineHeight: 30 },
    None: { marginTop: 16, textAlign: 'center', color: t.text3 },
  }),
)

export const EmojiPanel: FC<{
  onPick(e: string): void
  onClose(): void
  // something was found: the panel is shorter
  onSearching(searching: boolean): void
}> = observer(p => {
  const css = getCss()
  const t = ctx.theme.t
  const [tab, setTab] = useState(emojiFirstTab)
  const [q, setQ] = useState('')
  const [recent, setRecent] = useState<string[]>([])
  // Android Back closes the panel first (callkeep.ts onBackPressed), not the chat
  useEffect(() => addBackCloser(p.onClose), [p.onClose])
  useEffect(() => {
    RnAsyncStorage.getItem(recentKey)
      .then(v => v && setRecent(JSON.parse(v)))
      .catch(() => undefined)
  }, [])
  const list = useMemo(
    () =>
      q.trim()
        ? searchEmoji(getIndex(), q)
        : tab === 'recent'
          ? recent
          : getIndex().byTab[tab] || [],
    [q, tab, recent],
  )
  const pick = (e: string) => {
    p.onPick(e)
    const next = pushRecent(recent, e)
    setRecent(next)
    RnAsyncStorage.setItem(recentKey, JSON.stringify(next)).catch(
      () => undefined,
    )
  }
  const searching = !!q.trim()
  const { onSearching } = p
  useEffect(() => onSearching(searching), [searching, onSearching])
  return (
    <View style={css.Panel}>
      <View style={[css.Search, !!q && css.Search__active]}>
        <RnIcon path={mdiMagnify} size={20} color={t.text3} style={css.Icon} />
        <RnTextInput
          value={q}
          onChangeText={setQ}
          placeholder={intl`Search emoji`}
          placeholderTextColor={t.text3}
          autoCorrect={false}
          spellCheck={false}
          style={css.Input}
        />
        {!!q && (
          <RnTouchableOpacity
            onPress={() => setQ('')}
            style={css.Clear}
            accessibilityLabel={intl`Clear`}
          >
            <RnIcon path={mdiClose} size={14} color={t.bg} />
          </RnTouchableOpacity>
        )}
      </View>
      <View style={css.Tabs}>
        {emojiTabs.map(x => {
          const on = !searching && x.key === tab
          return (
            <Pressable
              key={x.key}
              onPress={() => {
                setQ('')
                setTab(x.key)
              }}
              style={[css.Tab, on && css.Tab__on]}
              accessibilityRole='tab'
              accessibilityLabel={tabTitle(x.key)}
              accessibilityState={{ selected: on }}
            >
              <RnIcon
                path={tabIcons[x.key]}
                size={22}
                color={on ? t.action : t.text3}
              />
            </Pressable>
          )
        })}
      </View>
      {!searching && <RnText style={css.Title}>{tabTitle(tab)}</RnText>}
      <FlatList
        key={searching ? 'q' : tab}
        style={searching && css.Found}
        data={list}
        keyExtractor={e => e}
        numColumns={emojiColumns}
        keyboardShouldPersistTaps='always'
        initialNumToRender={48}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => pick(item)}
            style={css.Cell}
            accessibilityLabel={item}
          >
            <RnText style={css.Emoji}>{item}</RnText>
          </Pressable>
        )}
        // board chat-emoji-recent-empty: Recent before any emoji was used says why it is empty
        ListEmptyComponent={
          searching ? (
            <RnText style={css.None}>{intl`No results`}</RnText>
          ) : tab === 'recent' ? (
            <RnText
              style={css.None}
            >{intl`Emoji you use will show here.`}</RnText>
          ) : null
        }
      />
    </View>
  )
})
