import { orderBy, uniq } from 'lodash'
import { observer } from 'mobx-react'
import { Component } from 'react'

import {
  mdiAccountCircleOutline,
  mdiAccountEditOutline,
  mdiMagnify,
  mdiPhone,
} from '#/assets/icons'
import { ContactSectionList } from '#/components/ContactSectionList'
import { UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout, LayoutSectionList } from '#/components/Layout'
import { MyStatus, myStatusHeight } from '#/components/MyStatus'
import { isEmbed } from '#/embed/polyfill'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { DelayFlag } from '#/utils/DelayFlag'

@observer
export class PageContactUsers extends Component {
  displayOfflineUsers = new DelayFlag()

  componentDidMount() {
    this.componentDidUpdate()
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
  renderUserSelectionMode = () => {
    const searchTxt = ctx.contact.usersSearchTerm.toLowerCase()
    const isShowOfflineUser = this.showOffline()
    const { displayUsers } = ctx.user.filterUser(searchTxt, isShowOfflineUser)
    return <ContactSectionList sectionListData={displayUsers} />
  }
  renderAllUserMode = () => {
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
        sections={groups}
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
    return (
      <Layout
        // the only phone item (Edit buddy list) is the icon beside search, like the Phonebook's +
        dropdown={
          ca.ucEnabled && isEmbed
            ? [
                {
                  label: ca.displayOfflineUsers
                    ? intl`Hide offline users`
                    : intl`Show offline users`,
                  onPress: () =>
                    ctx.account.upsertAccount({
                      id: ctx.auth.signedInId,
                      displayOfflineUsers: !ca.displayOfflineUsers,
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
        {!shown && (
          <EmptyState
            {...(q
              ? {
                  icon: mdiMagnify,
                  title: intl`No results`,
                  help: intl`Try another name or number.`,
                }
              : total
                ? {
                    icon: mdiAccountCircleOutline,
                    title: intl`No one is online`,
                    help: intl`Show offline users from the ⋯ menu.`,
                  }
                : {
                    icon: mdiAccountCircleOutline,
                    title: intl`No contacts yet`,
                    help: intl`Add colleagues with the edit button beside search.`,
                  })}
          />
        )}
        {!!shown &&
          (isUserSelectionMode
            ? this.renderUserSelectionMode()
            : this.renderAllUserMode())}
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
