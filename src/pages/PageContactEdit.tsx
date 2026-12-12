import { observer } from 'mobx-react'
import { Component } from 'react'
import type { ScrollView } from 'react-native'
import {
  ActivityIndicator,
  StyleSheet,
  TouchableWithoutFeedback,
  View,
} from 'react-native'

import { mdiFolderPlus } from '#/assets/icons'
import { ContactList } from '#/components/ContactList'
import { ContactSectionList } from '#/components/ContactSectionList'
import type { DropdownItemProps } from '#/components/DropdownItem'
import { Layout } from '#/components/Layout'
import { RnIcon } from '#/components/RnIcon'
import { RnSwitch } from '#/components/RnSwitch'
import { RnText } from '#/components/RnText'
import { RnTouchableOpacity } from '#/components/RnTouchableOpacity'
import { defaultTimeout } from '#/config'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnDropdown } from '#/stores/RnDropdown'
import { themed } from '#/stores/themeStore'
import { BackgroundTimer } from '#/utils/BackgroundTimer'

// group create/edit pages share the spinner place
export const css = StyleSheet.create({ loadingIcon: { marginTop: 20 } })

// design-style options card (like Settings rows): a switch per option, capacity under it
const getCss = themed(t =>
  StyleSheet.create({
    Card: {
      marginHorizontal: 16,
      marginTop: 8,
      borderRadius: t.radiusLg,
      backgroundColor: t.cardBg,
    },
    Row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    RowLine: { borderTopWidth: 1, borderColor: t.line },
    RowText: {
      flex: 1,
      marginRight: 12,
      color: t.text,
      fontSize: 16,
      lineHeight: 22,
    },
    // the switch draws 8 px up from its box (RnSwitch keeps old callers in place)
    Switch: { marginTop: 0 },
    // 40 px tap box that keeps the row at 48 px
    AddGroup: {
      width: 40,
      height: 40,
      marginVertical: -6,
      marginRight: 4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    Capacity: {
      marginHorizontal: 32,
      marginTop: 8,
      marginBottom: 8,
      color: t.text3,
      fontSize: 14,
      lineHeight: 20,
      fontVariant: ['tabular-nums'],
    },
    CapacityOver: { color: t.missed, fontWeight: '600' },
  }),
)

@observer
export class PageContactEdit extends Component {
  state = { didMount: false }

  componentDidMount() {
    if (ctx.auth.getCurrentAccount()?.ucEnabled) {
      ctx.user.loadUcBuddyList(true)
    } else {
      ctx.user.loadPbxBuddyList(true)
    }
    BackgroundTimer.setTimeout(
      () => this.setState({ didMount: true }),
      defaultTimeout,
    )
  }
  getDDOptions = (ddIndex: number): DropdownItemProps[] => [
    {
      title: intl`Add/Remove user`,
      onPress: () => this.onAddRemoveUser(ddIndex),
      disabled: ctx.user.dataGroupAllUser.length - 1 === ddIndex,
    },
    {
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
      title: intl`Remove group`,
      onPress: () => this.onRemoveGroup(ddIndex),
      disabled: ctx.user.dataGroupAllUser.length - 1 === ddIndex,
    },
  ]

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
    return (
      <Layout
        onBack={this.onGoBack}
        title={intl`Edit buddy list`}
        navRight={{
          label: intl`Save`,
          onPress: this.save,
          off: isCapacityInvalid,
        }}
        containerRef={this.setViewRef}
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        // grouping mode keeps the ScrollView: its dropdowns measure every section header
        noScroll={!isSelectEditGroupingAndUserOrder}
        // without the key, switching View <-> ScrollView in place crashes Fabric at 1000 users
        key={isSelectEditGroupingAndUserOrder ? 'grouping' : 'list'}
      >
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
                style={[cs.Row, !isDisableAddAllUserToTheList && cs.RowLine]}
                onPress={this.onSelectEditGroupingAndUserOrderOption}
              >
                <RnText style={cs.RowText}>
                  {buddyMode === 2
                    ? intl`Edit grouping and user order`
                    : intl`Display with grouping`}
                </RnText>
                {isSelectEditGroupingAndUserOrder && buddyMode === 2 && (
                  <RnTouchableOpacity
                    onPress={this.onAddGroup}
                    style={cs.AddGroup}
                  >
                    <RnIcon path={mdiFolderPlus} color={t.action} size={22} />
                  </RnTouchableOpacity>
                )}
                <RnSwitch
                  enabled={isSelectEditGroupingAndUserOrder}
                  style={cs.Switch}
                />
              </RnTouchableOpacity>
            </View>
            <RnText style={[cs.Capacity, isCapacityInvalid && cs.CapacityOver]}>
              {`${intl`Capacity`} ${count} / ${buddyMax}`}
            </RnText>
          </View>
        </TouchableWithoutFeedback>
        {!this.state.didMount ? (
          <ActivityIndicator style={css.loadingIcon} size='large' />
        ) : isSelectEditGroupingAndUserOrder ? (
          <ContactSectionList
            sectionListData={dataGroupAllUser}
            isEditMode={true}
            ddItems={this.getDDOptions(openedIndex)}
          />
        ) : (
          <ContactList data={dataListAllUser} />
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
    const { isCapacityInvalid, type } = ctx.user
    if (isCapacityInvalid) {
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
    RnAlert.error({
      message: intlDebug`Failed to save user list`,
      err,
    })
  }
}
