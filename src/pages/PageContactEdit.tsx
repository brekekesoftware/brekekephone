import { observer } from 'mobx-react'
import { Component } from 'react'
import type { ScrollView } from 'react-native'
import { StyleSheet, TouchableWithoutFeedback, View } from 'react-native'

import {
  mdiAccount,
  mdiAccountEditOutline,
  mdiCheckCircle,
  mdiCircleOutline,
  mdiFolderPlusOutline,
  mdiTrashCanOutline,
} from '#/assets/icons'
import { ContactList } from '#/components/ContactList'
import { ContactSectionList } from '#/components/ContactSectionList'
import { SectionTitle } from '#/components/ContactUserItem'
import type { DropdownItemProps } from '#/components/DropdownItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import { RnIcon } from '#/components/RnIcon'
import { RnSwitch } from '#/components/RnSwitch'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { ActivityIndicator } from '#/components/Spinner'
import { defaultTimeout } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnDropdown } from '#/stores/RnDropdown'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { isLarge } from '#/utils/largeFont'

// group create/edit pages share the spinner place
export const css = StyleSheet.create({ loadingIcon: { marginTop: 20 } })

// design .blk: a switch row per option, how many are chosen under them, New group as a text button
const getCss = themed(t =>
  StyleSheet.create({
    Card: { paddingHorizontal: 16 },
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 40,
      marginTop: 12,
    },
    RowText: {
      flex: 1,
      marginRight: 12,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
      fontWeight: '500',
    },
    // the switch draws 8 px up from its box (RnSwitch keeps old callers in place)
    Switch: { marginTop: 0 },
    AddGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      alignSelf: 'flex-start',
      minHeight: 48,
      marginTop: 4,
      // board: the text button sits inside the 16 pt card, with its own 16 pt padding
      marginLeft: 16,
      paddingHorizontal: 16,
    },
    AddGroupIcon: { flexGrow: 0 },
    AddGroupText: { color: t.action, fontSize: 16, fontWeight: '600' },
    Capacity: {
      marginHorizontal: 16,
      marginTop: 8,
      color: t.text3,
      fontSize: 12,
      lineHeight: 18,
      fontVariant: ['tabular-nums'],
    },
    CapacityOver: { color: t.missed, fontWeight: '600' },
    Wait: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingBottom: 64,
    },
    WaitText: { color: t.text2, fontSize: 14, lineHeight: 20 },
  }),
)

@observer
export class PageContactEdit extends Component {
  // board contacts-buddy-loading: Loading… until the list load ends (a slow load is
  // not 'No colleagues to choose'), and at least the page's open animation
  state = { didMount: false, loading: true }
  unmounted = false

  componentDidMount() {
    void this.load()
    BackgroundTimer.setTimeout(
      () => !this.unmounted && this.setState({ didMount: true }),
      defaultTimeout,
    )
  }
  componentWillUnmount() {
    this.unmounted = true
  }
  // also Try again of board contacts-buddy-empty
  load = async () => {
    this.setState({ loading: true })
    try {
      if (ctx.auth.getCurrentAccount()?.ucEnabled) {
        await ctx.user.loadUcBuddyList(true)
      } else {
        await ctx.user.loadPbxBuddyList(true)
      }
    } finally {
      if (!this.unmounted) {
        this.setState({ loading: false })
      }
    }
  }
  // board contacts-buddy-group-menu: an icon per row, Remove group red
  getDDOptions = (
    ddIndex: number,
  ): (DropdownItemProps & { icon: string; danger?: boolean })[] => [
    {
      icon: mdiAccountEditOutline,
      title: intl`Add or remove people`,
      onPress: () => this.onAddRemoveUser(ddIndex),
      disabled: ctx.user.dataGroupAllUser.length - 1 === ddIndex,
    },
    {
      icon: mdiCheckCircle,
      title: intl`Check all`,
      onPress: (e?: MouseEvent) => {
        e?.stopPropagation?.()
        this.onCheckAll(ddIndex)
      },
      disabled:
        ctx.user.isSelectedAddAllUser ||
        !ctx.user.dataGroupAllUser[ddIndex]?.data?.length,
    },
    {
      icon: mdiCircleOutline,
      title: intl`Uncheck all`,
      onPress: (e?: MouseEvent) => {
        e?.stopPropagation?.()
        this.onUncheckAll(ddIndex)
      },
      disabled:
        ctx.user.isSelectedAddAllUser ||
        !ctx.user.dataGroupAllUser[ddIndex]?.data?.length,
    },
    {
      icon: mdiTrashCanOutline,
      danger: true,
      title: intl`Remove group`,
      onPress: () => this.onRemoveGroup(ddIndex),
      disabled: ctx.user.dataGroupAllUser.length - 1 === ddIndex,
    },
  ]

  // (No group) with Add all on has nothing to do: no ⋯ (it opened an empty sheet)
  hasGroupMenu = (index: number) =>
    this.getDDOptions(index).some(o => !o.disabled)

  openGroupMenu = (index: number) => {
    const items = this.getDDOptions(index).filter(o => !o.disabled)
    RnPicker.open({
      title: ctx.user.dataGroupAllUser[index]?.title,
      cancelLabel: intl`Cancel`,
      options: items.map((o, i) => ({
        key: i,
        label: o.title as string,
        icon: o.icon,
        danger: o.danger,
        redSmall: o.danger,
        together: true,
      })),
      onSelect: (i: number) => items[i].onPress?.(),
    })
  }

  onAddRemoveUser = (ddIndex: number) => {
    RnDropdown.close()
    ctx.nav.goToPageContactGroupEdit({
      groupName: ctx.user.dataGroupAllUser[ddIndex].title,
      listItem: ctx.user.dataGroupAllUser[ddIndex].data.map(itm => itm),
    })
    this.scrollToTopListContact()
  }

  onCheckAll = (groupIndex: number) => {
    RnDropdown.close()
    ctx.user.selectAllUserIdsByGroup(groupIndex)
  }

  onUncheckAll = (groupIndex: number) => {
    RnDropdown.close()
    ctx.user.unselectAllUserIdsByGroup(groupIndex)
  }

  onRemoveGroup = (ddIndex: number) => {
    RnDropdown.close()
    RnDropdown.removeSection(
      ddIndex,
      ctx.user.dataGroupAllUser[ddIndex]?.data?.length,
    )
    ctx.user.removeGroup(ddIndex)
  }

  onSelectEditGroupingAndUserOrderOption = () => {
    RnDropdown.close()
    if (!ctx.user.isSelectEditGroupingAndUserOrder) {
      RnDropdown.setShouldUpdatePosition(true)
    }
    ctx.user.toggleIsSelectEditGroupingAndUserOrder()
  }

  onAddGroup = () => {
    ctx.nav.goToPageContactGroupCreate()
    this.scrollToTopListContact()
  }

  onGoBack = () => {
    if (ctx.auth.getCurrentAccount()?.ucEnabled) {
      ctx.user.loadUcBuddyList()
    }
    RnDropdown.close()
    ctx.nav.backToPageContactUsers()
  }

  view?: ScrollView
  setViewRef = (ref: ScrollView) => {
    this.view = ref
  }

  scrollToTopListContact = () =>
    BackgroundTimer.setTimeout(() => {
      this.view?.scrollTo({ y: 0, animated: true })
    }, 1000)

  render() {
    const {
      buddyMax,
      dataListAllUser,
      isSelectedAddAllUser,
      selectedUserIds,
      isDisableAddAllUserToTheList,
      isSelectEditGroupingAndUserOrder,
      isCapacityInvalid,
      dataGroupAllUser,
      buddyMode,
    } = ctx.user
    const { openedIndex } = RnDropdown
    const cs = getCss()
    const t = ctx.theme.t
    const count = isSelectedAddAllUser
      ? dataListAllUser.length
      : Object.keys(selectedUserIds).length
    const countLine = [
      intl`${count} of ${buddyMax} chosen`,
      isCapacityInvalid && intl`uncheck ${count - buddyMax} to save`,
      isSelectedAddAllUser &&
        intl`everyone is in; turn this off to pick people`,
    ]
      .filter(Boolean)
      .join(' · ')
    // board contacts-buddy-empty: no other user (or the list did not come): one empty
    // block with Try again in place of the switches and the list, Save off
    const ready = this.state.didMount && !this.state.loading
    const none = ready && !dataListAllUser.length
    // large font: the switches over the list are its first row, so the list has room
    const inList = isLarge() && !isSelectEditGroupingAndUserOrder
    // no switch or count before the list: their defaults are not real
    const card = ready && (
      <TouchableWithoutFeedback onPress={RnDropdown.close}>
        <View>
          <View style={cs.Card}>
            {!isDisableAddAllUserToTheList && (
              <RnTouchableOpacity
                style={cs.Row}
                onPress={ctx.user.toggleIsSelectedAddAllUser}
              >
                <RnText style={cs.RowText}>
                  {intl`Add all users to the list`}
                </RnText>
                <RnSwitch enabled={isSelectedAddAllUser} style={cs.Switch} />
              </RnTouchableOpacity>
            )}
            <RnTouchableOpacity
              style={cs.Row}
              onPress={this.onSelectEditGroupingAndUserOrderOption}
            >
              <RnText style={cs.RowText}>{intl`Display with grouping`}</RnText>
              <RnSwitch
                enabled={isSelectEditGroupingAndUserOrder}
                style={cs.Switch}
              />
            </RnTouchableOpacity>
          </View>
          <RnText style={[cs.Capacity, isCapacityInvalid && cs.CapacityOver]}>
            {countLine}
          </RnText>
          {isSelectEditGroupingAndUserOrder && buddyMode === 2 && (
            <RnTouchableOpacity onPress={this.onAddGroup} style={cs.AddGroup}>
              <RnIcon
                path={mdiFolderPlusOutline}
                color={t.action}
                size={20}
                style={cs.AddGroupIcon}
              />
              <RnText style={cs.AddGroupText}>{intl`New group`}</RnText>
            </RnTouchableOpacity>
          )}
        </View>
      </TouchableWithoutFeedback>
    )
    const wait = (
      <View style={cs.Wait}>
        <ActivityIndicator size='small' color={t.action} />
        <RnText style={cs.WaitText}>{intl`Loading…`}</RnText>
      </View>
    )
    return (
      <Layout
        // design contacts-buddy-edit: back to Contacts, the tab bar stays
        backLabel={intl`Contacts`}
        menu='contact'
        // no Colleagues/Phonebook/Chat strip on this page
        segment={[]}
        onBack={this.onGoBack}
        title={intl`Edit buddy list`}
        navRight={{
          label: intl`Save`,
          onPress: this.save,
          off: !ready || isCapacityInvalid || none,
        }}
        containerRef={this.setViewRef}
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        // grouping mode keeps the ScrollView: its dropdowns measure every section header
        noScroll={!isSelectEditGroupingAndUserOrder}
        topInList
        // without the key, switching View <-> ScrollView in place crashes Fabric at 1000 users
        key={isSelectEditGroupingAndUserOrder ? 'grouping' : 'list'}
      >
        {none ? (
          <EmptyState
            icon={mdiAccount}
            title={intl`No colleagues to choose`}
            help={intl`Users on your PBX show here. If you expected some, check the connection, then try again.`}
            action={{
              label: intl`Try again`,
              onPress: this.load,
              secondary: true,
            }}
          />
        ) : (
          <>
            {!inList && card}
            {inList ? (
              <ContactList
                data={ready ? dataListAllUser : []}
                header={
                  <>
                    {card}
                    {ready && <SectionTitle title={intl`Colleagues`} />}
                  </>
                }
                empty={ready ? undefined : wait}
              />
            ) : !ready ? (
              wait
            ) : isSelectEditGroupingAndUserOrder ? (
              <ContactSectionList
                sectionListData={dataGroupAllUser}
                isEditMode={true}
                ddItems={this.getDDOptions(openedIndex)}
                onGroupMenu={this.openGroupMenu}
                hasGroupMenu={this.hasGroupMenu}
              />
            ) : (
              <>
                <SectionTitle title={intl`Colleagues`} />
                <ContactList data={dataListAllUser} />
              </>
            )}
          </>
        )}
      </Layout>
    )
  }

  saveUC = () => {
    const { isSelectedAddAllUser, groups, dataListAllUser, selectedUserIds } =
      ctx.user
    const data = [
      ...groups,
      ...dataListAllUser.filter(u => selectedUserIds[u.user_id]),
    ]
    ctx.uc
      .saveProperties(!isSelectedAddAllUser, data)
      .then(this.onSaveSuccess)
      .catch(this.onSaveFailure)
  }
  savePBX = () => {
    const { isSelectedAddAllUser, groups, dataListAllUser, selectedUserIds } =
      ctx.user
    const data = {
      screened: !isSelectedAddAllUser,
      users: [
        ...groups,
        ...dataListAllUser.filter(u => selectedUserIds[u.user_id]),
      ],
    }
    ctx.auth.savePbxBuddyList(data)
    ctx.user.updateDisplayGroupList()
    this.onGoBack()
  }
  save = () => {
    const { isCapacityInvalid, type, dataListAllUser } = ctx.user
    const ready = this.state.didMount && !this.state.loading
    if (!ready || isCapacityInvalid || !dataListAllUser.length) {
      return
    }
    if (type === 'UcBuddy') {
      this.saveUC()
    } else {
      this.savePBX()
    }
  }
  onSaveSuccess = () => {
    ctx.account.saveAccountsToLocalStorageDebounced()
    ctx.user.updateDisplayGroupList()
    this.onGoBack()
  }
  onSaveFailure = (err: Error) => {
    // design contacts-buddy-save-failed: the page stays, a toast says what next
    // no technical detail line: the board shows the words only
    console.error('buddy list not saved:', err)
    ctx.toast.error(
      {
        message: intlDebug`Couldn’t save the list. Check the connection and tap Save again.`,
      },
      5000,
      true,
    )
  }
}
