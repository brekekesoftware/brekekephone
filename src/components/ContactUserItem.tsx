import Clipboard from '@react-native-clipboard/clipboard'
import { decode } from 'html-entities'
import { isEmpty } from 'lodash'
import { observable, runInAction } from 'mobx'
import { observer } from 'mobx-react'
import type { ComponentProps, FC, ReactNode } from 'react'
import { useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'

import {
  mdiAccount,
  mdiAccountGroup,
  mdiCallMade,
  mdiCallMissed,
  mdiCallReceived,
  mdiCheckCircle,
  mdiCircleOutline,
  mdiContentCopy,
  mdiLock,
  mdiPhoneIncoming,
  mdiPhoneMissed,
  mdiPhoneOutgoing,
  mdiVideo,
  mdiWeb,
} from '#/assets/icons'
import type { Conference } from '#/brekekejs'
import { Constants } from '#/brekekejs/ucclient'
import { Avatar } from '#/components/Avatar'
import { RnIcon, RnImage, RnText, RnTouchableOpacity } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { v } from '#/components/variables'
import { isAndroid, isIos, isWeb } from '#/config'
import type { Phonebook } from '#/stores/contactStore'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import type { RnPickerOption } from '#/stores/RnPicker'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { useLargeFont } from '#/utils/largeFont'
import { maxScale } from '#/utils/largeFontRules'
import { isNumberName, monogram } from '#/utils/monogram'
import { realAvatar } from '#/utils/realAvatar'

const css = StyleSheet.create({
  Outer: {
    borderBottomWidth: 1,
    borderColor: v.borderBg,
  },
  Inner: {
    flexDirection: 'row',
    paddingLeft: 10,
  },
  Inner_selected: {
    backgroundColor: v.colors.primaryFn(0.5),
  },
  //
  WithSpace: {
    marginVertical: 5,
  },
  //
  Text: {
    flex: 1,
    paddingTop: 7,
    paddingLeft: 10,
  },
  NameWithStatus: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
  },
  Status: {
    top: 2,
    left: 3,
    color: v.subColor,
  },
  //
  Detail: {
    flexDirection: 'row',
  },
  CallIcon: {
    flex: null as any,
    ...Platform.select({
      web: {
        flex: 0,
        paddingLeft: 6,
        paddingRight: 10,
      },
    }),
  },
  CallCreatedAt: {
    left: 3,
    color: v.subColor,
  },
  //
  ButtonIcon: {
    padding: 10,
  },
  LastDate: {
    marginVertical: 10,
    marginRight: 15,
    paddingTop: 7,
  },
  VGroup: {
    overflow: 'hidden',
    backgroundColor: v.borderBg,
    width: 50,
    height: 50,
    borderRadius: 25,
    marginVertical: 5,
    alignItems: 'center',
  },
  disableContainer: {
    opacity: 0.5,
  },
})

const getThemeCss = themed(t =>
  StyleSheet.create({
    Outer: { borderColor: t.line, marginLeft: 16, paddingRight: 6 },
    Inner: { paddingLeft: 0 },
    Name: { color: t.text, fontWeight: '600' },
    Sub: { color: t.text3 },
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
      paddingLeft: 16,
      paddingRight: 8,
    },
    // recents row: padding moves into the touchable so the tap area stays the same
    RowSplit: { paddingVertical: 0, paddingLeft: 0 },
    RowTap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'stretch',
      paddingVertical: 8,
      paddingLeft: 16,
    },
    RowBody: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      alignSelf: 'stretch',
      paddingVertical: 4,
    },
    RowDivider: {
      borderTopWidth: 1,
      borderStyle: t.dividerStyle,
      borderColor: t.line,
    },
    RowTxt: { flex: 1, minWidth: 0 },
    // Transfer to (keys with words): on Android the name and number stand 1.3 pt
    // under the board's line beside the two keys (A68)
    RowTxt__keys: isAndroid ? { top: -1.3 } : {},
    RowName: { flexDirection: 'row', gap: 4 },
    RowNameText: {
      flexShrink: 1,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '500',
      // Android draws a row's name 0.3 to 1 pt high against the board (A68)
      ...(isAndroid ? { top: 0.4 } : null),
    },
    RowCount: { color: t.text3, fontSize: 16, lineHeight: 22 },
    RowCount__cut: { marginLeft: 4 },
    RowNameText__cut: { marginRight: 4 },
    RowSub: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    RowIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    RowHit: { color: t.action, fontWeight: '700' },
    RowNoNumber: { color: t.action },
    // board contacts-pb-row-wait: a short grey bar where the number goes
    RowNumberWait: {
      width: 104,
      height: 12,
      marginTop: 4,
      marginBottom: 2,
      borderRadius: 6,
      backgroundColor: t.lineStrong,
    },
    RowSubText: { flexShrink: 1, color: t.text3, fontSize: 14, lineHeight: 20 },
    RowChip: {
      paddingHorizontal: 4,
      borderRadius: 4,
      backgroundColor: t.surface,
      color: t.text2,
      fontSize: 12,
      lineHeight: 17,
      overflow: 'hidden',
      // iOS draws the chip one pixel low beside the number (A70)
      ...(isIos ? { top: -1 / 3 } : null),
    },
    RowTime: {
      alignSelf: 'flex-start',
      paddingTop: 2,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      fontVariant: ['tabular-nums'],
    },
    // large font: the time and the presence go under the name, the Transfer
    // keys under the row
    RowBody__stacked: {
      flexDirection: 'column',
      alignItems: 'stretch',
      justifyContent: 'center',
      gap: 0,
    },
    RowTxt__stacked: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    Row__wrap: { flexWrap: 'wrap' },
    RowKeys: {
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'flex-end',
      flexWrap: 'wrap',
      // wider than a space of the grown words, so two words do not read as one
      columnGap: 24,
      rowGap: 8,
    },
    // design .crow .end-t: a chat row's time starts 0.25rem down, a call's 2
    ChatTime: { paddingTop: 4 },
    RowCallBtn: {
      width: 40,
      height: 40,
      borderRadius: t.btnRadius,
      alignItems: 'center',
      justifyContent: 'center',
    },
    RowCallBtnText: {
      width: 'auto',
      minWidth: 44,
      height: 48,
      // Android centres the icon and word 1 pt over the board's line (A68)
      ...(isAndroid ? { top: 1 } : null),
    },
    // design .xk: icon and word stand together in the middle of the key; RnIcon
    // is flex: 1 by default and pushed the word to the key's bottom (7 pt low)
    RowCallIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    // board v02-pick: the one transfer button is a grey square (design .iconbtn)
    RowCallTile: {
      backgroundColor: t.surface,
      borderRadius: t.radius,
    },
    RowCallText: {
      color: t.action,
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '600',
    },
    // design .prow: 1rem on both sides (recents rows keep 0.5rem on the right)
    RowContact: { paddingRight: 16 },
    RowOff: { opacity: 0.5 },
    // design .prow .ck / .pick: a 24 pt mdi check-circle or circle-outline icon
    Check: {
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Av: {
      width: 40,
      height: 40,
      borderRadius: 20,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.surface,
    },
    AvImage: { width: 40, height: 40 },
    AvText: { color: t.text2, fontSize: 14, fontWeight: '600' },
    ContactName: { fontWeight: '600' },
    // design contacts-pb-unnamed .noname: an entry with no name, grey and regular
    NoName: { color: t.text3, fontWeight: '400' },
    NewDot: {
      alignSelf: 'center',
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: t.action,
    },
    St: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    StText: { color: t.text2, fontSize: 14, lineHeight: 20 },
    Dot: { width: 8, height: 8, borderRadius: 4 },
    DotRing: { borderWidth: 1.5, borderColor: t.text3 },
    Sect: {
      marginHorizontal: t.dayRule ? 16 : 0,
      paddingTop: 16,
      paddingBottom: 4,
      paddingHorizontal: t.dayRule ? 0 : 16,
      borderBottomWidth: t.dayRule ? 1 : 0,
      borderColor: t.text,
      color: t.text2,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: '600',
    },
    SectCount: {
      color: t.text3,
      fontWeight: '400',
      fontVariant: ['tabular-nums'],
    },
  }),
)

export const SectionTitle = observer(
  ({ title, count }: { title: string; count?: string }) => (
    <RnText subTitle style={getThemeCss().Sect}>
      {title}
      {!!count && <Text style={getThemeCss().SectCount}>{` ${count}`}</Text>}
    </RnText>
  ),
)

export const presenceDotColor = (presence: string) =>
  presence === 'online'
    ? 'hsl(145, 60%, 40%)'
    : presence === 'idle'
      ? ctx.theme.t.warn
      : presence === 'offline'
        ? 'transparent'
        : ctx.theme.t.missed

const busyTalkerStatuses = ['calling', 'ringing', 'talking', 'holding']

// a colleague's presence for a row: on a PBX call first, then the UC status
// (UC off: everyone counts as online, no label)
const rowPresence = (id: string, status?: string) => {
  const onCall = ctx.contact
    .getPbxUserById(id)
    ?.talkers?.some(k => busyTalkerStatuses.includes(k.status))
  const presence = onCall
    ? 'talking'
    : ctx.auth.getCurrentAccount()?.ucEnabled
      ? status || ctx.contact.getUcUserById(id)?.status || 'offline'
      : 'online'
  const label = {
    talking: intl`On a call`,
    busy: intl`Busy`,
    idle: intl`Away`,
    offline: intl`Offline`,
  }[presence]
  return { presence, label }
}

// the call button last tapped: it spins while that call starts
const callTap = observable({ key: '' })

// A name and its "(6)". Android measures the "…" of a cut name with another font
// than it draws, 4 pt too narrow, so the dots ran into the count (A68): a cut
// name (the count then ends at the row's end) gets that room back. With no count
// the dots ran into the time beside the row (A69): same room, kept by the name
const NameWithCount = observer(
  ({ count, children }: { count?: number; children: ReactNode }) => {
    const tcss = getThemeCss()
    const { large } = useLargeFont()
    const [cut, setCut] = useState(false)
    const size = useRef({ row: 0, end: 0 })
    const measure = (part: Partial<typeof size.current>) => {
      Object.assign(size.current, part)
      const { row, end } = size.current
      if (isAndroid && row && end) {
        setCut(end > row - 0.6)
      }
    }
    // large font: "(4)" goes on after the name's last word; as a part of its own
    // it was squeezed by a long name and broke into "(4" and ")"
    if (large) {
      return (
        <RnText style={tcss.RowNameText}>
          {children}
          {!!count && count > 1 && (
            <RnText style={tcss.RowCount}> ({count})</RnText>
          )}
        </RnText>
      )
    }
    const counted = !!count && count > 1
    return (
      <View
        style={tcss.RowName}
        onLayout={e => measure({ row: e.nativeEvent.layout.width })}
      >
        <RnText
          singleLine
          style={[tcss.RowNameText, !counted && cut && tcss.RowNameText__cut]}
          onLayout={
            counted
              ? undefined
              : e =>
                  // the room it gave up still counts, or it would flip back
                  measure({ end: e.nativeEvent.layout.width + (cut ? 4 : 0) })
          }
        >
          {children}
        </RnText>
        {counted && (
          <RnText
            style={[tcss.RowCount, cut && tcss.RowCount__cut]}
            onLayout={e => {
              const { x, width } = e.nativeEvent.layout
              measure({ end: x + width })
            }}
          >
            ({count})
          </RnText>
        )}
      </View>
    )
  },
)

export type UserItemProps = ComponentProps<typeof UserItem>
export const UserItem: FC<
  Partial<{
    answered: boolean
    avatar: string
    created: string
    icons: string[]
    iconColors: string[]
    iconFuncs: Function[]
    iconLabels: string[]
    // a short word under the icon (Transfer to: Talk first / Now)
    iconTexts: string[]
    loadings?: number[] | true
    id: string
    incoming: boolean
    isRecentCall: boolean
    isRecentChat: boolean
    lastMessage: ReactNode
    lastMessageDate: string
    name: string
    partyNumber: string
    selected: boolean
    statusText: string
    canTouch: boolean
    group: boolean
    // a joined web chat in the Chat list: the globe face (board chat-list-webchat-row)
    webchat?: boolean
    partyName: string
    isVoicemail?: boolean
    status?: string
    disabled?: boolean
    isSelection?: boolean
    // chat pick pages (New group chat, Invite people): the check at the row end
    checkRight?: boolean
    isSelected?: boolean
    parkNumber?: string
    phonebook?: string
    reason?: string
    onSelect?: () => void
    phonebookInfo?: Phonebook
    onPress?: Function | undefined
    count?: number
    line?: string
    divider?: boolean
    subIcon?: string
    subText?: string
    hit?: string
    video?: boolean
    isContact?: boolean
    unread?: boolean
    iconTile?: boolean
    // design contacts-pb-unnamed: the name is the 'No name' placeholder (grey, regular)
    noName?: boolean
  }>
> = observer(p0 => {
  const {
    answered,
    avatar: avatarUrl,
    created,
    icons,
    iconColors,
    iconFuncs,
    iconLabels,
    iconTexts,
    iconTile,
    loadings,
    id,
    incoming,
    isRecentCall,
    isRecentChat,
    webchat,
    lastMessage,
    lastMessageDate,
    name,
    partyNumber,
    selected,
    statusText,
    canTouch,
    group,
    partyName,
    isVoicemail,
    disabled,
    isSelection,
    checkRight,
    isSelected,
    parkNumber,
    phonebook,
    reason,
    onSelect,
    phonebookInfo,
    onPress,
    count,
    line,
    divider,
    subIcon,
    subText,
    hit,
    video,
    isContact,
    unread,
    noName,
    ...p
  } = p0
  // the server's grey 'no image' photo shows as initials, like the design
  const avatar = realAvatar(avatarUrl)

  // pressable for web with onLongPress
  const tcss = getThemeCss()
  const t = ctx.theme.t
  const Container = canTouch ? (isWeb ? Pressable : RnTouchableOpacity) : View
  const { large, stacked } = useLargeFont()

  const isGroupAvailable = (groupId: string) => {
    const groupInfo: Conference = ctx.uc.getChatGroupInfo(groupId)
    const groupStatus = groupInfo.conf_status
    if (groupStatus === Constants.CONF_STATUS_INACTIVE) {
      ctx.chat.showGroupGone(groupId, name)
      return false
    } else if (groupStatus === Constants.CONF_STATUS_INVITED) {
      // not declined yet: the Join / Decline sheet of the chat list, not 'declined'
      ctx.chat.handleMoveToChatGroupDetail(groupId).catch(console.error)
      return false
    } else {
      return true
    }
  }
  const onPressItem = () => {
    if (onPress) {
      return onPress()
    }
    if (!partyNumber) {
      return
    }
    if (partyNumber.startsWith('uc')) {
      const groupId = partyNumber.replace('uc', '')
      if (isGroupAvailable(partyNumber.replace('uc', ''))) {
        ctx.nav.goToPageChatGroupDetail({ groupId })
      }
    } else {
      ctx.nav.goToPageChatDetail({ buddy: partyNumber })
    }
  }

  const callKey = (i: number) =>
    `${phonebookInfo?.id || id || partyNumber}-${i}`
  const onPressIcons = (i: number) => {
    runInAction(() => {
      callTap.key = callKey(i)
    })
    if (partyNumber?.startsWith('uc')) {
      if (isGroupAvailable(partyNumber.replace('uc', ''))) {
        iconFuncs?.[i]?.()
      }
    } else {
      iconFuncs?.[i]?.()
    }
  }

  const onLongPressItem = async () => {
    if (phonebookInfo && isEmpty(phonebookInfo?.info)) {
      // board contacts-copy-failed: a failed read says so, no copy sheet
      const pb = await ctx.contact.readPhonebook(phonebookInfo.id)
      if (!pb) {
        const who = phonebookInfo.display_name || name || intl`No name`
        ctx.toast.warning(
          intl`Couldn’t get the numbers of ${who}. Check the connection, then try again.`,
          4000,
          true,
        )
        return
      }
      Object.assign(phonebookInfo, pb)
    }
    const number = partyNumber ?? id
    const numbers = [
      [number, ''],
      [phonebookInfo?.info?.$tel_work, intl`Work`],
      [phonebookInfo?.info?.$tel_mobile, intl`Mobile`],
      [phonebookInfo?.info?.$tel_home, intl`Home`],
    ]
    const options: RnPickerOption['options'] = []
    numbers.forEach(([value, kind]) => {
      // maybe value is '0'
      if (value !== null && value !== undefined && value !== '') {
        options.push({
          key: value,
          label: value,
          // design contacts-copy-number: the kind small and grey on the right
          aside: kind,
          icon: mdiContentCopy,
        })
      }
    })

    if (!options.length) {
      return
    }
    RnPicker.open({
      title: phonebookInfo?.display_name || name || id,
      // nothing is picked until a number is tapped (design: Cancel)
      cancelLabel: intl`Cancel`,
      options,
      onSelect: (n: string) => Clipboard.setString(n),
    })
  }

  if (isRecentCall) {
    // answered by a colleague (reason set) is not a missed call, like the design
    const missed = incoming && !answered && !reason
    // the PBX gives the number as the name when it knows no name: then the
    // row is unnamed (number once, direction word under it), like the design
    const anyName = partyName || name || getPbxName({ partyNumber })
    const shownName = anyName && anyName !== partyNumber ? anyName : ''
    const dirWord = missed
      ? intl`Missed`
      : incoming
        ? intl`Incoming`
        : intl`Outgoing`
    // design: every match is marked (action colour, weight 700), case-insensitive
    const withHit = (s: string) => {
      const low = s.toLowerCase()
      const h = hit?.toLowerCase() || ''
      if (!h || low.indexOf(h) < 0) {
        return s
      }
      const parts: ReactNode[] = []
      let from = 0
      for (let at = low.indexOf(h); at >= 0; at = low.indexOf(h, from)) {
        parts.push(s.slice(from, at))
        parts.push(
          <Text key={at} style={tcss.RowHit}>
            {s.slice(at, at + h.length)}
          </Text>,
        )
        from = at + h.length
      }
      parts.push(s.slice(from))
      return <>{parts}</>
    }
    return (
      // proposal 05: the row and its call button are two screen reader items
      // (one touchable around both hid the button from VoiceOver)
      <View style={[tcss.Row, tcss.RowSplit]}>
        <Container
          style={tcss.RowTap}
          onPress={onPressItem}
          onLongPress={onLongPressItem}
        >
          <View
            style={[
              tcss.RowBody,
              stacked && tcss.RowBody__stacked,
              divider && tcss.RowDivider,
            ]}
          >
            <View style={[tcss.RowTxt, stacked && tcss.RowTxt__stacked]}>
              <NameWithCount count={count}>
                {withHit(shownName || partyNumber || intl`Hidden number`)}
              </NameWithCount>
              <View style={tcss.RowSub}>
                <RnIcon
                  path={
                    subIcon ||
                    (missed
                      ? mdiCallMissed
                      : incoming
                        ? mdiCallReceived
                        : mdiCallMade)
                  }
                  color={missed && !subIcon ? t.missed : t.text3}
                  size={16}
                  style={tcss.RowIcon}
                />
                {video && (
                  <RnIcon
                    path={mdiVideo}
                    color={t.text3}
                    size={16}
                    style={tcss.RowIcon}
                  />
                )}
                {!!line && <RnText style={tcss.RowChip}>{line}</RnText>}
                <RnText singleLine style={tcss.RowSubText}>
                  {subText ||
                    (reason && reason[0].toUpperCase() + reason.slice(1)) ||
                    (shownName ? withHit(partyNumber || '') : dirWord)}
                </RnText>
              </View>
            </View>
            {!!created && (
              <RnText style={[tcss.RowTime, stacked && { paddingTop: 0 }]}>
                {created}
              </RnText>
            )}
          </View>
        </Container>
        {icons?.map((_, i) => (
          <RnTouchableOpacity
            accessibilityLabel={iconLabels?.[i]}
            accessibilityRole='button'
            disabled={ctx.call.isStartingCall}
            loading={loadings === true || loadings?.[i]}
            key={i}
            onPress={() => onPressIcons(i)}
            style={tcss.RowCallBtn}
          >
            {/* board contact-call-loading: the tapped call button spins until the call starts */}
            {ctx.call.isStartingCall && callTap.key === callKey(i) ? (
              <ActivityIndicator size='small' color={t.action} />
            ) : (
              <RnIcon path={_} color={t.action} size={20} />
            )}
          </RnTouchableOpacity>
        ))}
        {!icons?.length && <View style={tcss.RowCallBtn} />}
      </View>
    )
  }

  // pick rows (Edit buddy list, group members, phonebook delete): the design row with a
  // round check at the left (chat pick pages: at the right); the caller's touchable toggles it
  if (isSelection) {
    const shownName = name || id || ''
    // design .prow: 'number · note' under the name; chat pick rows also show the presence
    const note =
      statusText || (id ? ctx.contact.getUcUserById(id)?.statusText : '')
    const selSub =
      subText ||
      [id && id !== shownName && id, note].filter(Boolean).join(' · ')
    const { presence, label: presenceLabel } = id
      ? rowPresence(id, p0.status)
      : { presence: 'online', label: undefined }
    const check =
      disabled && !isSelected ? (
        // design icon('lock', 'ck'): the lock fills the check place, no ring
        <View style={tcss.Check}>
          <RnIcon path={mdiLock} color={t.text3} size={24} />
        </View>
      ) : (
        <RnTouchableOpacity
          onPress={() => onSelect?.()}
          disabled={!!disabled}
          style={tcss.Check}
        >
          <RnIcon
            path={isSelected ? mdiCheckCircle : mdiCircleOutline}
            color={isSelected ? t.action : t.text3}
            size={24}
          />
        </RnTouchableOpacity>
      )
    const st = checkRight && !!presenceLabel && (
      <View style={tcss.St}>
        <View
          style={[
            tcss.Dot,
            { backgroundColor: presenceDotColor(presence) },
            presence === 'offline' && tcss.DotRing,
          ]}
        />
        <RnText style={tcss.StText}>{presenceLabel}</RnText>
      </View>
    )
    return (
      <View
        style={[
          tcss.Row,
          tcss.RowContact,
          disabled && tcss.RowOff,
          checkRight && presence === 'offline' && tcss.RowOff,
        ]}
      >
        {!checkRight && check}
        {!!id && (
          <View style={tcss.Av}>
            {avatar ? (
              <RnImage source={{ uri: avatar }} style={tcss.AvImage} />
            ) : isNumberName(shownName) ? (
              // a number has no initials: a person icon, not its first digit
              <RnIcon path={mdiAccount} color={ctx.theme.t.text2} size={22} />
            ) : (
              <RnText
                maxFontSizeMultiplier={maxScale.avatar}
                style={tcss.AvText}
              >
                {monogram(shownName)}
              </RnText>
            )}
          </View>
        )}
        <View style={[tcss.RowTxt, !!iconTexts && tcss.RowTxt__keys]}>
          <RnText
            singleLine
            style={[tcss.RowNameText, tcss.ContactName, noName && tcss.NoName]}
          >
            {shownName}
          </RnText>
          {!!selSub && (
            <RnText singleLine style={tcss.RowSubText}>
              {selSub}
            </RnText>
          )}
          {stacked && st}
        </View>
        {!stacked && st}
        {checkRight && check}
      </View>
    )
  }

  // a chat in the Chat tab: the design's conversation row (railway.html
  // talk groups, base.css .prow): 2.5rem face or the group icon, name 600 with
  // the action dot when unread (.prow.new), the last words and time in text-3
  if (isRecentChat) {
    const shownName = name || id || ''
    return (
      <View style={[tcss.Row, tcss.RowContact]}>
        <View style={tcss.Av}>
          {webchat ? (
            <RnIcon path={mdiWeb} color={t.action} size={20} />
          ) : group ? (
            <RnIcon path={mdiAccountGroup} color={t.action} size={20} />
          ) : avatar ? (
            <RnImage source={{ uri: avatar }} style={tcss.AvImage} />
          ) : isNumberName(shownName) ? (
            <RnIcon path={mdiAccount} color={t.text2} size={22} />
          ) : (
            <RnText maxFontSizeMultiplier={maxScale.avatar} style={tcss.AvText}>
              {monogram(shownName)}
            </RnText>
          )}
        </View>
        <View style={tcss.RowTxt}>
          <View style={tcss.RowName}>
            <RnText singleLine style={[tcss.RowNameText, tcss.ContactName]}>
              {shownName}
            </RnText>
            {!!unread && <View style={tcss.NewDot} />}
          </View>
          {!!lastMessage && (
            <RnText singleLine keepLines={3} style={tcss.RowSubText}>
              {typeof lastMessage === 'string'
                ? decode(lastMessage.trim())
                : lastMessage}
            </RnText>
          )}
          {stacked && !!lastMessageDate && (
            <RnText style={tcss.RowTime}>{lastMessageDate}</RnText>
          )}
        </View>
        {!stacked && !!lastMessageDate && (
          <RnText style={[tcss.RowTime, tcss.ChatTime]}>
            {lastMessageDate}
          </RnText>
        )}
      </View>
    )
  }

  if (isContact) {
    const shownName = name || id || ''
    const pbInfo = phonebookInfo?.info
    const subNumber =
      pbInfo?.$tel_work || pbInfo?.$tel_mobile || pbInfo?.$tel_home || ''
    const { presence, label: presenceLabel } = phonebookInfo
      ? { presence: 'online', label: undefined }
      : rowPresence(id as string, p0.status)
    const note =
      statusText || ctx.contact.getUcUserById(id as string)?.statusText
    const userSub = [id !== shownName && id, note].filter(Boolean).join(' · ')
    // a read entry with no number has no call button: the row opens the entry
    const noNumber = !!phonebookInfo?.loaded && !subNumber
    const numberFailed =
      !!phonebookInfo && !!ctx.contact.pbNumberFailed[phonebookInfo.id]
    const st = !!presenceLabel && (
      <View style={tcss.St}>
        <View
          style={[
            tcss.Dot,
            { backgroundColor: presenceDotColor(presence) },
            presence === 'offline' && tcss.DotRing,
          ]}
        />
        <RnText style={tcss.StText}>{presenceLabel}</RnText>
      </View>
    )
    const keys = noNumber
      ? !!icons?.length && <View style={tcss.RowCallBtn} />
      : icons?.map((_, i) => (
          <RnTouchableOpacity
            disabled={ctx.call.isStartingCall}
            loading={loadings === true || loadings?.[i]}
            key={i}
            accessibilityLabel={iconLabels?.[i]}
            onPress={() => onPressIcons(i)}
            style={[
              tcss.RowCallBtn,
              !!iconTexts && tcss.RowCallBtnText,
              !!iconTexts && large && { height: 'auto', minHeight: 48 },
              iconTile && tcss.RowCallTile,
            ]}
          >
            {ctx.call.isStartingCall && callTap.key === callKey(i) ? (
              <ActivityIndicator size='small' color={t.action} />
            ) : (
              <RnIcon
                path={_}
                color={t.action}
                size={20}
                style={!!iconTexts && tcss.RowCallIcon}
              />
            )}
            {!!iconTexts?.[i] && (
              <RnText style={tcss.RowCallText}>{iconTexts[i]}</RnText>
            )}
          </RnTouchableOpacity>
        ))
    return (
      <Container
        style={[
          tcss.Row,
          tcss.RowContact,
          stacked && !!iconTexts && tcss.Row__wrap,
          presence === 'offline' && tcss.RowOff,
        ]}
        onPress={onPressItem}
        onLongPress={onLongPressItem}
      >
        {!phonebookInfo && (
          <View style={tcss.Av}>
            {avatar ? (
              <RnImage source={{ uri: avatar }} style={tcss.AvImage} />
            ) : isNumberName(shownName) ? (
              // a number has no initials: a person icon, not its first digit
              <RnIcon path={mdiAccount} color={ctx.theme.t.text2} size={22} />
            ) : (
              <RnText
                maxFontSizeMultiplier={maxScale.avatar}
                style={tcss.AvText}
              >
                {monogram(shownName)}
              </RnText>
            )}
          </View>
        )}
        <View style={tcss.RowTxt}>
          <RnText
            singleLine
            style={[tcss.RowNameText, tcss.ContactName, noName && tcss.NoName]}
          >
            {shownName}
          </RnText>
          {/* an entry read with no number shows its name only, on the call button's
                line (a blank line under it put the name above the button) */}
          {/* a user whose name is its number (PBX with no names) shows it once */}
          {noNumber ? (
            <RnText singleLine style={[tcss.RowSubText, tcss.RowNoNumber]}>
              {phonebookInfo?.shared
                ? intl`No number`
                : intl`No number · tap to add one`}
            </RnText>
          ) : phonebookInfo && !subNumber && numberFailed ? (
            // board contacts-pb-row-wait: the read failed (a tap reads it again)
            <RnText singleLine style={tcss.RowSubText}>
              {intl`Number didn’t load`}
            </RnText>
          ) : phonebookInfo && !subNumber ? (
            // board contacts-pb-row-wait: the number is still being read
            <View style={tcss.RowNumberWait} />
          ) : (
            !(!phonebookInfo && !userSub) && (
              <RnText singleLine style={tcss.RowSubText}>
                {phonebookInfo ? subNumber : userSub}
              </RnText>
            )
          )}
          {stacked && st}
        </View>
        {!stacked && st}
        {stacked && !!iconTexts ? (
          <View style={tcss.RowKeys}>{keys}</View>
        ) : (
          keys
        )}
      </Container>
    )
  }

  return (
    <Container
      style={[css.Outer, tcss.Outer, disabled && css.disableContainer]}
      onPress={onPressItem}
      onLongPress={onLongPressItem}
    >
      <View style={[css.Inner, tcss.Inner, selected && css.Inner_selected]}>
        {group ? (
          <View style={css.VGroup}>
            <RnIcon
              path={mdiAccountGroup}
              size={40}
              color={v.colors.greyTextChat}
            />
          </View>
        ) : !parkNumber ? (
          <Avatar
            source={{ uri: avatar as string }}
            status={p0.status}
            {...p}
            style={css.WithSpace}
          />
        ) : null}
        <View style={[css.Text, css.WithSpace]}>
          <View style={css.NameWithStatus}>
            <RnText
              black
              bold
              singleLine
              style={[tcss.Name, noName && tcss.NoName]}
            >
              {partyName ||
                name ||
                getPbxName({ partyNumber }) ||
                partyNumber ||
                id}
            </RnText>
            {!!statusText && (
              <RnText normal singleLine small style={[css.Status, tcss.Sub]}>
                {statusText}
              </RnText>
            )}
          </View>
          {!!parkNumber && (
            <RnText normal small style={[css.CallCreatedAt, tcss.Sub]}>
              {intl`Park number: ` + `${parkNumber}`}
            </RnText>
          )}

          {!!phonebook && (
            <RnText normal small style={[css.CallCreatedAt, tcss.Sub]}>
              {phonebook}
            </RnText>
          )}
          {!!lastMessage && (
            <RnText normal singleLine keepLines={3} small>
              {typeof lastMessage === 'string'
                ? decode(lastMessage.trim())
                : lastMessage}
            </RnText>
          )}
          {isVoicemail && (
            <View style={css.Detail}>
              <RnIcon
                color={incoming && !answered ? t.missed : t.text3}
                path={
                  incoming && !answered
                    ? mdiPhoneMissed
                    : incoming && answered
                      ? mdiPhoneIncoming
                      : mdiPhoneOutgoing
                }
                size={14}
                style={css.CallIcon}
              />
              <RnText normal small style={[css.CallCreatedAt, tcss.Sub]}>
                {intl`Voicemail`}
              </RnText>
            </View>
          )}
        </View>
        {!!lastMessage && isRecentChat && (
          <View style={css.LastDate}>
            <RnText normal singleLine small>
              {lastMessageDate}
            </RnText>
          </View>
        )}
        {icons?.map((_, i) => (
          <RnTouchableOpacity
            disabled={ctx.call.isStartingCall}
            loading={loadings === true || loadings?.[i]}
            key={i}
            onPress={() => onPressIcons(i)}
          >
            <RnIcon
              path={_}
              color={iconColors?.[i] || t.action}
              style={css.ButtonIcon}
            />
          </RnTouchableOpacity>
        ))}
      </View>
    </Container>
  )
})
