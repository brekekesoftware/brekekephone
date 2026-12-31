import RnAsyncStorage from '@react-native-async-storage/async-storage'
import { orderBy } from 'lodash'
import { action, observable, reaction } from 'mobx'
import { observer } from 'mobx-react'
import type { ReactElement } from 'react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  mdiAccountPlus,
  mdiCloudOffOutline,
  mdiDialpad,
  mdiMagnify,
  mdiPhone,
  mdiPhoneForward,
} from '#/assets/icons'
import { ContactSectionList } from '#/components/ContactSectionList'
import { UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout, LayoutSectionList } from '#/components/Layout'
import { setPageCallTransferChooseUser } from '#/components/navigationConfig'
import { RnText } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import type { RnPickerOption } from '#/stores/RnPicker'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { colleaguesView } from '#/utils/colleaguesView'
import { isLarge } from '#/utils/largeFont'
import type { TransferKind } from '#/utils/transferChoice'
import {
  transferRowKinds,
  transferSheetStale,
  twoTransferIconsOn,
} from '#/utils/transferChoice'

const getCss = themed(t =>
  StyleSheet.create({
    // board transfer-loading: a spinner and Loading… where the list will be
    Wait: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingBottom: 48,
    },
    WaitText: { color: t.text2, fontSize: 14, lineHeight: 20 },
  }),
)

export const transferMode = observable({ talkFirst: true, twoIcons: true })
RnAsyncStorage.getItem('twoTransferIcons').then(
  action((v: string | null) => {
    transferMode.twoIcons = twoTransferIconsOn(v)
  }),
)
export const setTwoTransferIcons = action((on: boolean) => {
  transferMode.twoIcons = on
  RnAsyncStorage.setItem('twoTransferIcons', on ? '1' : '0')
})
// the ongoing call's id from observables only (getOngoingCall writes state)
const ongoingCallId = () =>
  ctx.call.calls.find(c => c.id === ctx.call.ongoingCallId)?.id
const ongoingCallIdNow = ongoingCallId
export const askTransfer = (id: string, name: string) => {
  const openedFor = ongoingCallIdNow() || ''
  // board v02-choice: the sheet closes when its call ends (Samsung 12-20: it stayed
  // over the company page after the call ended, and its rows did nothing)
  // RnPicker keeps an observable copy of the sheet (not this object), so 'still ours'
  // = not dismissed yet and the open sheet has our title (another sheet may replace it)
  let open = true
  const stop = () => {
    open = false
    stopWatch()
  }
  const stopWatch = reaction(
    () => ongoingCallIdNow(),
    now => {
      if (!transferSheetStale(openedFor, now)) {
        return
      }
      const ours = open && RnPicker.currentRnPicker?.title === picker.title
      stop()
      ours && RnPicker.dismiss()
    },
  )
  const picker: RnPickerOption = {
    title: intl`Transfer to ${name}`,
    cancelLabel: intl`Cancel`,
    options: [
      {
        key: 'attended',
        label: intl`Talk to them first, then transfer`,
        sub: intl`The caller waits on hold`,
        icon: mdiPhoneForward,
      },
      {
        key: 'blind',
        label: intl`Transfer now`,
        sub: intl`The call goes to them at once`,
        icon: mdiPhone,
      },
    ],
    onSelect: (k: string) => transferWithToast(id, k === 'blind'),
    onDismiss: stop,
  }
  RnPicker.open(picker)
}
export const runTransfer = (kind: TransferKind, id: string, name: string) =>
  kind === 'ask'
    ? askTransfer(id, name)
    : transferWithToast(id, kind === 'blind')
export const transferRow = (id: string, name: string) => {
  const who = name || id
  const { buttons, tap } = transferRowKinds(
    transferMode.twoIcons,
    transferMode.talkFirst,
  )
  const labels = {
    ask: intl`Transfer to ${who}`,
    attended: intl`Talk first, then transfer to ${who}`,
    blind: intl`Transfer now to ${who}`,
  }
  const texts = { ask: '', attended: intl`Talk first`, blind: intl`Now` }
  return {
    icons: buttons.map(k => (k === 'blind' ? mdiPhone : mdiPhoneForward)),
    iconFuncs: buttons.map(k => () => runTransfer(k, id, who)),
    iconLabels: buttons.map(k => labels[k]),
    iconTexts: transferMode.twoIcons ? buttons.map(k => texts[k]) : undefined,
    iconTile: !transferMode.twoIcons,
    onPress: () => runTransfer(tap, id, who),
  }
}
export const transferWithToast = async (id: string, blind: boolean) => {
  const oc = ctx.call.getOngoingCall()
  if (!oc) {
    return
  }
  const who = ctx.contact.getPbxUserById(id)?.name || id
  const caller = oc.getDisplayName()
  const ok = await (blind ? oc.transferBlind(id) : oc.transferAttended(id))
  if (!ok) {
    ctx.toast.warning(intl`Transfer failed. You are back with ${caller}.`)
  } else if (blind) {
    ctx.toast.success(intl`Sent to ${who}`)
  }
}

@observer
export class PageCallTransferChooseUser extends Component {
  prevId?: string
  @observable accessor txtSearch: string = ''
  componentDidMount() {
    if (!ctx.contact.pbxUsers.length) {
      ctx.contact.getPbxUsers()
    }
    this.componentDidUpdate()
  }
  componentDidUpdate = () => {
    const oc = ctx.call.getOngoingCall()
    if (this.prevId && this.prevId !== oc?.id) {
      ctx.nav.backToPageCallManage()
    }
    this.prevId = oc?.id
  }

  resolveMatch = (id: string) => {
    const match = ctx.contact.getPbxUserById(id)
    const ucUser = ctx.contact.getUcUserById(id) || {}
    return {
      name: match.name,
      avatar: ucUser.avatar,
      number: id,
      status: ucUser.status,
      calling: !!match.talkers?.filter(t => t.status === 'calling').length,
      ringing: !!match.talkers?.filter(t => t.status === 'ringing').length,
      talking: !!match.talkers?.filter(t => t.status === 'talking').length,
      holding: !!match.talkers?.filter(t => t.status === 'holding').length,
    }
  }
  noHits = (isUserSelectionMode: boolean) => {
    const q = this.txtSearch.toLowerCase()
    if (!q) {
      return false
    }
    if (isUserSelectionMode) {
      const { displayUsers } = ctx.user.filterUser(this.txtSearch, true)
      return !displayUsers.some(s => s.data.length)
    }
    return !ctx.contact.pbxUsers.some(u => {
      const name = (ctx.contact.getPbxUserById(u.id)?.name || '').toLowerCase()
      return name.includes(q) || u.id.toLowerCase().includes(q)
    })
  }
  renderUserSelectionMode = (empty?: ReactElement) => {
    const { displayUsers } = ctx.user.filterUser(this.txtSearch, true)
    if (this.txtSearch && !displayUsers.some(s => s.data.length)) {
      if (!isLarge()) {
        return renderNoResults()
      }
      empty = renderNoResults()
    }
    return (
      <ContactSectionList
        sectionListData={displayUsers}
        transferRow={transferRow}
        empty={empty}
      />
    )
  }
  renderAllUserMode = (empty?: ReactElement) => {
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return null
    }
    const datas = ctx.contact.pbxUsers.map(u => u.id).map(this.resolveMatch)
    const users = datas.filter(i => {
      const name = i.name.toLowerCase()
      const txtSearch = this.txtSearch.toLowerCase()
      const number = i.number.toLowerCase()
      return name.includes(txtSearch) || number.includes(txtSearch)
    })
    users.forEach(u => {
      u.name = u.name || u.number || ''
    })
    if (this.txtSearch && !users.length) {
      if (!isLarge()) {
        return renderNoResults()
      }
      empty = renderNoResults()
    }
    // design: one list like Contacts, offline people dimmed at the bottom
    const groups = [
      {
        title: '',
        data: orderBy(users, [
          u => !!ca.ucEnabled && (!u.status || u.status === 'offline'),
          'name',
        ]),
      },
    ]
    return (
      <LayoutSectionList
        sections={empty ? [] : groups}
        ListEmptyComponent={empty}
        keyExtractor={(item, index) => item.number}
        renderItem={({
          item,
          index,
        }: {
          item: ItemUser['item']
          index: number
        }) => <RenderItemUser item={item} index={index} />}
      />
    )
  }
  render() {
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return null
    }
    const isUserSelectionMode = ctx.auth.isBigMode() || !ca.pbxLocalAllUsers
    const talkFirst = transferMode.talkFirst
    const segment = transferMode.twoIcons
    // board transfer-none: no one found -> no mode help line (no row to tap)
    const noHits = this.noHits(isUserSelectionMode)
    // boards transfer-loading / transfer-search-failed: the list has not come yet, or did
    // not come: the same states as Colleagues (the switch, search and keypad still work)
    const total = isUserSelectionMode
      ? ctx.user.filterUser('', true).totalContact
      : ctx.contact.pbxUsers.length
    const view = colleaguesView({
      shown: total,
      total,
      q: '',
      loaded: ctx.contact.colleaguesLoaded,
      failed: ctx.contact.colleaguesFailed,
      pbxState: ctx.auth.pbxState,
      pbxFailures: ctx.auth.pbxTotalFailure,
    })
    const css = getCss()
    // large font: the list stays mounted in every state (topInList), so the
    // search field in it keeps its focus while the words change the state
    const state =
      view === 'loading' ? (
        <View style={css.Wait}>
          <ActivityIndicator size='small' color={css.WaitText.color} />
          <RnText style={css.WaitText}>{intl`Loading…`}</RnText>
        </View>
      ) : view === 'failed' ? (
        <EmptyState
          icon={mdiCloudOffOutline}
          title={intl`Couldn’t load colleagues`}
          help={intl`Check the connection, then try again. You can also type a number with the keypad.`}
          action={{
            label: intl`Try again`,
            onPress: ctx.contact.reloadColleagues,
            primary: true,
          }}
        />
      ) : view === 'noContacts' && !this.txtSearch ? (
        // board transfer-empty: the list came with nobody in it and nothing is typed;
        // the board draws a person with a plus (add colleagues), not a plain person circle
        <EmptyState
          icon={mdiAccountPlus}
          title={intl`No colleagues to transfer to`}
          help={intl`Add colleagues with the edit button on Contacts, or tap the keypad to type a number.`}
        />
      ) : undefined
    const list = () =>
      isUserSelectionMode
        ? this.renderUserSelectionMode(state)
        : this.renderAllUserMode(state)

    return (
      <Layout
        onBack={ctx.nav.backToPageCallManage}
        backLabel={ctx.call.getOngoingCall()?.getDisplayName()}
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        noScroll
        topInList
        // board transfer-pick: the list runs to the screen's own bar
        noEndSpace
        title={intl`Transfer to`}
        segment={
          segment
            ? [
                {
                  key: 'talkFirst',
                  label: intl`Talk first`,
                  active: talkFirst,
                  onPress: () => (transferMode.talkFirst = true),
                },
                {
                  key: 'sendNow',
                  label: intl`Send now`,
                  active: !talkFirst,
                  onPress: () => (transferMode.talkFirst = false),
                },
              ]
            : undefined
        }
        segmentHint={
          !segment
            ? undefined
            : noHits
              ? ''
              : talkFirst
                ? intl`You talk to them first. The caller waits on hold.`
                : intl`Their phone rings with the caller. You leave the call.`
        }
        search={{
          value: this.txtSearch,
          onValueChange: (v: string) => {
            this.txtSearch = v
          },
          placeholder: intl`Search name or extension`,
          action: {
            icon: mdiDialpad,
            label: intl`Keypad`,
            onPress: ctx.nav.goToPageCallTransferDial,
          },
        }}
      >
        {isLarge() ? list() : state || list()}
      </Layout>
    )
  }
}

const renderNoResults = () => (
  <EmptyState
    icon={mdiMagnify}
    title={intl`No results`}
    help={intl`Try another name, or tap the keypad to type a number.`}
  />
)

setPageCallTransferChooseUser(PageCallTransferChooseUser)
type ItemUser = {
  item: {
    number: string
    name: string
    avatar?: string
    status?: string
  }
  index: number
}
const RenderItemUser = observer(({ item, index }: ItemUser) => (
  <UserItem
    isContact
    key={index}
    id={item.number}
    name={item.name}
    avatar={item.avatar}
    status={item.status}
    canTouch
    {...transferRow(item.number, item.name)}
  />
))
