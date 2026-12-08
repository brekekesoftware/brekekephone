import Clipboard from '@react-native-clipboard/clipboard'
import { decode } from 'html-entities'
import { isEmpty } from 'lodash'
import { observer } from 'mobx-react'
import type { FC, ReactNode } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'

import {
  mdiAccountGroup,
  mdiCallMade,
  mdiCallMissed,
  mdiCallReceived,
  mdiContentCopy,
  mdiPhoneIncoming,
  mdiPhoneMissed,
  mdiPhoneOutgoing,
} from '#/assets/icons'
import type { Conference } from '#/brekekejs'
import { Constants } from '#/brekekejs/ucclient'
import { Avatar } from '#/components/Avatar'
import { RnIcon, RnText, RnTouchableOpacity } from '#/components/Rn'
import { RnCheckBox } from '#/components/RnCheckbox'
import { v } from '#/components/variables'
import { isWeb } from '#/config'
import type { Phonebook } from '#/stores/contactStore'
import { getPbxName } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import type { RnPickerOption } from '#/stores/RnPicker'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'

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
  CheckboxContainer: {
    alignItems: 'center',
    flexDirection: 'row',
    marginRight: 15,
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
    RowName: { flexDirection: 'row', gap: 4 },
    RowNameText: {
      flexShrink: 1,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '500',
    },
    RowCount: { color: t.text3, fontSize: 16, lineHeight: 22 },
    RowSub: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    RowIcon: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
    RowHit: { color: t.action, fontWeight: '600' },
    RowSubText: { flexShrink: 1, color: t.text3, fontSize: 14, lineHeight: 20 },
    RowChip: {
      paddingHorizontal: 4,
      borderRadius: 4,
      backgroundColor: t.surface,
      color: t.text2,
      fontSize: 12,
      lineHeight: 17,
      overflow: 'hidden',
    },
    RowTime: {
      alignSelf: 'flex-start',
      paddingTop: 2,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      fontVariant: ['tabular-nums'],
    },
    RowCallBtn: {
      width: 40,
      height: 40,
      borderRadius: t.btnRadius,
      alignItems: 'center',
      justifyContent: 'center',
    },
  }),
)

export const UserItem: FC<
  Partial<{
    answered: boolean
    avatar: string
    created: string
    icons: string[]
    iconColors: string[]
    iconFuncs: Function[]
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
    partyName: string
    isVoicemail?: boolean
    status?: string
    disabled?: boolean
    isSelection?: boolean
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
  }>
> = observer(p0 => {
  const {
    answered,
    avatar,
    created,
    icons,
    iconColors,
    iconFuncs,
    loadings,
    id,
    incoming,
    isRecentCall,
    isRecentChat,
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
    ...p
  } = p0

  // pressable for web with onLongPress
  const tcss = getThemeCss()
  const t = ctx.theme.t
  const Container = canTouch ? (isWeb ? Pressable : RnTouchableOpacity) : View

  const isGroupAvailable = (groupId: string) => {
    const groupInfo: Conference = ctx.uc.getChatGroupInfo(groupId)
    const groupStatus = groupInfo.conf_status
    if (
      groupStatus === Constants.CONF_STATUS_INACTIVE ||
      groupStatus === Constants.CONF_STATUS_INVITED
    ) {
      RnAlert.error({
        message: intlDebug`You have rejected this group or it has been deleted`,
      })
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

  const onPressIcons = (i: number) => {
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
      const pb = await ctx.pbx.getContact(phonebookInfo.id)
      ctx.contact.upsertPhonebook(pb as Phonebook)
      Object.assign(phonebookInfo, pb)
    }
    const number = partyNumber ?? id
    const numbers = [
      number,
      phonebookInfo?.info?.$tel_home,
      phonebookInfo?.info?.$tel_mobile,
      phonebookInfo?.info?.$tel_work,
    ]
    const options: RnPickerOption['options'] = []
    numbers.forEach((value, index) => {
      // maybe value is '0'
      if (value !== null && value !== undefined && value !== '') {
        options.push({
          key: value,
          label: value,
          icon: mdiContentCopy,
        })
      }
    })

    if (!options.length) {
      return
    }
    RnPicker.open({
      options,
      onSelect: (n: string) => Clipboard.setString(n),
    })
  }

  if (isRecentCall) {
    const missed = incoming && !answered
    const shownName = partyName || name || getPbxName({ partyNumber })
    const dirWord = missed
      ? intl`Missed`
      : incoming
        ? intl`Incoming`
        : intl`Outgoing`
    const withHit = (s: string) => {
      const at = hit ? s.toLowerCase().indexOf(hit.toLowerCase()) : -1
      if (!hit || at < 0) {
        return s
      }
      return (
        <>
          {s.slice(0, at)}
          <Text style={tcss.RowHit}>{s.slice(at, at + hit.length)}</Text>
          {s.slice(at + hit.length)}
        </>
      )
    }
    return (
      <Container
        style={tcss.Row}
        onPress={onPressItem}
        onLongPress={onLongPressItem}
      >
        <View style={[tcss.RowBody, divider && tcss.RowDivider]}>
          <View style={tcss.RowTxt}>
            <View style={tcss.RowName}>
              <RnText singleLine style={tcss.RowNameText}>
                {withHit(shownName || partyNumber || intl`Hidden number`)}
              </RnText>
              {!!count && count > 1 && (
                <RnText style={tcss.RowCount}>({count})</RnText>
              )}
            </View>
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
              {!!line && <RnText style={tcss.RowChip}>{line}</RnText>}
              <RnText singleLine style={tcss.RowSubText}>
                {subText ||
                  reason ||
                  (shownName ? withHit(partyNumber || '') : dirWord)}
              </RnText>
            </View>
          </View>
          {!!created && <RnText style={tcss.RowTime}>{created}</RnText>}
        </View>
        {icons?.map((_, i) => (
          <RnTouchableOpacity
            disabled={ctx.call.isStartingCall}
            loading={loadings === true || loadings?.[i]}
            key={i}
            onPress={() => onPressIcons(i)}
            style={tcss.RowCallBtn}
          >
            <RnIcon path={_} color={t.action} size={20} />
          </RnTouchableOpacity>
        ))}
        {!icons?.length && <View style={tcss.RowCallBtn} />}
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
              style={[
                tcss.Name,
                name === intl`<Unnamed>` && { color: t.text3 },
              ]}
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
            <RnText normal singleLine small>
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

        {!!isSelection && (
          <View style={css.CheckboxContainer}>
            <RnCheckBox
              isSelected={!!isSelected}
              onPress={() => (onSelect ? onSelect() : true)}
              disabled={disabled || false}
            />
          </View>
        )}
      </View>
    </Container>
  )
})
