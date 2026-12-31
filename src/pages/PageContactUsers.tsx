import { orderBy, uniq } from 'lodash'
import { observer } from 'mobx-react'
import type { ReactElement } from 'react'
import { Component } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  mdiAccount,
  mdiAccountEditOutline,
  mdiCloudOffOutline,
  mdiDotsVertical,
  mdiMagnify,
  mdiPhone,
} from '#/assets/icons'
import { ContactSectionList } from '#/components/ContactSectionList'
import { UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout, LayoutSectionList } from '#/components/Layout'
import { MyStatus, myStatusHeight } from '#/components/MyStatus'
import { RnText } from '#/components/Rn'
import { ActivityIndicator } from '#/components/Spinner'
import { isEmbed } from '#/embed/polyfill'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnPicker } from '#/stores/RnPicker'
import { themed } from '#/stores/themeStore'
import { colleaguesView } from '#/utils/colleaguesView'
import { DelayFlag } from '#/utils/DelayFlag'
import { isLarge } from '#/utils/largeFont'

const mdiEyeOffOutline =
  'M2,5.27L3.28,4L20,20.72L18.73,22L15.65,18.92C14.5,19.3 13.28,19.5 12,19.5C7,19.5 2.73,16.39 1,12C1.69,10.24 2.79,8.69 4.19,7.46L2,5.27M12,9A3,3 0 0,1 15,12C15,12.35 14.94,12.69 14.83,13L11,9.17C11.31,9.06 11.65,9 12,9M12,4.5C17,4.5 21.27,7.61 23,12C22.18,14.08 20.79,15.88 19,17.19L17.58,15.76C18.94,14.82 20.06,13.54 20.82,12C19.17,8.64 15.76,6.5 12,6.5C10.91,6.5 9.84,6.68 8.84,7L7.3,5.47C8.74,4.85 10.33,4.5 12,4.5M3.18,12C4.83,15.36 8.24,17.5 12,17.5C12.69,17.5 13.37,17.43 14,17.29L11.72,15C10.29,14.85 9.15,13.71 9,12.28L5.6,8.87C4.61,9.72 3.78,10.78 3.18,12Z'

const getCss = themed(t =>
  StyleSheet.create({
    // like the Phonebook's Loading… row (board contacts-pb-loading)
    Wait: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 44,
      paddingTop: 8,
      paddingBottom: 16,
    },
    WaitText: { color: t.text2, fontSize: 14, lineHeight: 20 },
  }),
)

let usersLoadedAt = 0

@observer
export class PageContactUsers extends Component {
  displayOfflineUsers = new DelayFlag()

  componentDidMount() {
    this.componentDidUpdate()
    // users made on the PBX after sign-in show without a new sign-in (csv:373); at most every 10 s for long lists
    if (
      ctx.auth.pbxState === 'success' &&
      !ctx.auth.isBigMode() &&
      ctx.auth.getCurrentAccount()?.pbxLocalAllUsers !== false &&
      Date.now() - usersLoadedAt > 10000
    ) {
      usersLoadedAt = Date.now()
      void ctx.contact.getPbxUsers()
    }
  }

  getMatchUserIds = () => {
    const userIds = uniq([
      ...ctx.contact.pbxUsers.map(u => u.id),
      ...ctx.contact.ucUsers.map(u => u.id),
    ])
    return userIds.filter(this.isMatchUser)
  }
  resolveUser = (id: string) => {
    const pbxUser = ctx.contact.getPbxUserById(id) || {}
    const ucUser = ctx.contact.getUcUserById(id) || {}
    const u = {
      ...pbxUser,
      ...ucUser,
    }
    return u
  }
  isMatchUser = (id: string) => {
    if (!id) {
      return false
    }
    let userId = id
    let pbxUserName: string
    const pbxUser = ctx.contact.getPbxUserById(id)
    if (pbxUser) {
      pbxUserName = pbxUser.name
    } else {
      pbxUserName = ''
    }
    let ucUserName: string
    const ucUser = ctx.contact.getUcUserById(id)
    if (ucUser) {
      ucUserName = ucUser.name
    } else {
      ucUserName = ''
    }
    //
    userId = userId.toLowerCase()
    pbxUserName = pbxUserName.toLowerCase()
    ucUserName = ucUserName.toLowerCase()
    const txt = ctx.contact.usersSearchTerm.toLowerCase()
    return (
      userId.includes(txt) ||
      pbxUserName.includes(txt) ||
      ucUserName.includes(txt)
    )
  }

  // design: offline colleagues are always listed, dimmed at the bottom, with no setting;
  // only an embedding page can still hide them (ucDisplayOfflineUsers)
  showOffline = () =>
    !ctx.auth.getCurrentAccount()?.ucEnabled ||
    !isEmbed ||
    this.displayOfflineUsers.enabled
  componentDidUpdate = () => {
    const ca = ctx.auth.getCurrentAccount()
    if (this.displayOfflineUsers.enabled !== ca?.displayOfflineUsers) {
      this.displayOfflineUsers.setEnabled(ca?.displayOfflineUsers)
    }
  }
  getCounts = (isUserSelectionMode: boolean) => {
    const showOffline = this.showOffline()
    if (!isUserSelectionMode) {
      const allUsers = this.getMatchUserIds().map(this.resolveUser)
      const shown = showOffline
        ? allUsers.length
        : allUsers.filter(i => i.status && i.status !== 'offline').length
      const total = uniq([
        ...ctx.contact.pbxUsers.map(u => u.id),
        ...ctx.contact.ucUsers.map(u => u.id),
      ]).length
      return { shown, total }
    }
    const { displayUsers, totalContact } = ctx.user.filterUser(
      ctx.contact.usersSearchTerm.toLowerCase(),
      showOffline,
    )
    const shown = displayUsers.reduce((n, s) => n + s.data.length, 0)
    return { shown, total: totalContact }
  }
  renderUserSelectionMode = (empty?: ReactElement) => {
    const searchTxt = ctx.contact.usersSearchTerm.toLowerCase()
    const isShowOfflineUser = this.showOffline()
    const { displayUsers } = ctx.user.filterUser(searchTxt, isShowOfflineUser)
    return <ContactSectionList sectionListData={displayUsers} empty={empty} />
  }
  renderAllUserMode = (empty?: ReactElement) => {
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return null
    }
    const allUsers = this.getMatchUserIds().map(this.resolveUser)
    const onlineUsers = allUsers.filter(i => i.status && i.status !== 'offline')
    type User = (typeof allUsers)[0]
    const displayUsers = this.showOffline() ? allUsers : onlineUsers
    displayUsers.forEach(u => {
      u.name = u.name || u.id || ''
    })
    const groups: { title: string; data: User[] }[] = [
      {
        title: '',
        data: orderBy(displayUsers, [
          u => !u.status || u.status === 'offline',
          'name',
        ]),
      },
    ]
    return (
      <LayoutSectionList
        sections={empty ? [] : groups}
        ListEmptyComponent={empty}
        keyExtractor={(item, index) => item.id}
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
    const { shown, total } = this.getCounts(isUserSelectionMode)
    const q = ctx.contact.usersSearchTerm
    const view = colleaguesView({
      shown,
      total,
      q,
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
        // board contacts-loading: the list has not arrived yet since start / sign in
        <View style={css.Wait}>
          <ActivityIndicator size='small' color={css.WaitText.color} />
          <RnText style={css.WaitText}>{intl`Loading…`}</RnText>
        </View>
      ) : view !== 'list' ? (
        <EmptyState
          {...(view === 'failed'
            ? {
                // board contacts-load-failed: the list did not come, not 'No contacts yet'
                icon: mdiCloudOffOutline,
                title: intl`Colleagues could not load`,
                help: intl`Check the connection, then try again.`,
                action: {
                  label: intl`Try again`,
                  onPress: ctx.contact.reloadColleagues,
                  primary: true,
                },
              }
            : view === 'noResults'
              ? {
                  icon: mdiMagnify,
                  title: intl`No results`,
                  help: intl`Try another name or number.`,
                }
              : view === 'noOnline'
                ? {
                    icon: mdiAccount,
                    title: intl`No one is online`,
                    help: this.showOffline()
                      ? ''
                      : intl`Offline colleagues are hidden.`,
                    action: this.showOffline()
                      ? undefined
                      : {
                          label: intl`Show offline users`,
                          onPress: () =>
                            ctx.account.upsertAccount({
                              id: ctx.auth.signedInId,
                              displayOfflineUsers: true,
                            }),
                          secondary: true,
                        },
                  }
                : {
                    icon: mdiAccount,
                    title: intl`No contacts yet`,
                    help: intl`Add colleagues with the edit button beside search.`,
                  })}
        />
      ) : undefined
    const list = () =>
      isUserSelectionMode
        ? this.renderUserSelectionMode(state)
        : this.renderAllUserMode(state)
    return (
      <Layout
        // the only phone item (Edit buddy list) is the icon beside search, like the Phonebook's +
        // embedded: the ⋮ opens the same sheet as the Phonebook's
        dropdown={
          ca.ucEnabled && isEmbed
            ? [
                {
                  icon: mdiDotsVertical,
                  label: 'More options',
                  onPress: () =>
                    RnPicker.open({
                      title: intl`Colleagues`,
                      options: [
                        {
                          key: 'offline',
                          label: ca.displayOfflineUsers
                            ? intl`Hide offline users`
                            : intl`Show offline users`,
                          icon: mdiEyeOffOutline,
                        },
                      ],
                      onSelect: () =>
                        ctx.account.upsertAccount({
                          id: ctx.auth.signedInId,
                          displayOfflineUsers: !ca.displayOfflineUsers,
                        }),
                    }),
                },
              ]
            : undefined
        }
        menu='contact'
        // My status sits in the page top under the tabs, like the design
        below={
          ca.ucEnabled
            ? { node: <MyStatus />, height: myStatusHeight }
            : undefined
        }
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        noScroll
        topInList
        subMenu='users'
        title={intl`Contacts`}
        search={{
          value: q,
          onValueChange: (v: string) => {
            ctx.contact.usersSearchTerm = v
          },
          placeholder: intl`Search name or number`,
          action: {
            icon: mdiAccountEditOutline,
            label: intl`Edit buddy list`,
            onPress: ctx.nav.goToPageContactEdit,
          },
        }}
      >
        {isLarge() ? list() : state || list()}
      </Layout>
    )
  }
}

type ItemUser = {
  item: {
    id: string
  }
  index: number
}
const RenderItemUser = observer(({ item, index }: ItemUser) => (
  <UserItem
    isContact
    iconFuncs={[() => ctx.call.startCall(item.id)]}
    loadings
    icons={[mdiPhone]}
    {...item}
    canTouch
    onPress={
      ctx.auth.getCurrentAccount()?.ucEnabled
        ? () => ctx.nav.goToPageChatDetail({ buddy: item.id })
        : undefined
    }
  />
))
