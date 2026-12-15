import { orderBy } from 'lodash'
import { observable } from 'mobx'
import { observer } from 'mobx-react'
import { Component } from 'react'

import { mdiDialpad, mdiMagnify } from '#/assets/icons'
import { ContactSectionList } from '#/components/ContactSectionList'
import { UserItem } from '#/components/ContactUserItem'
import { EmptyState } from '#/components/EmptyState'
import { Layout, LayoutSectionList } from '#/components/Layout'
import { setPageCallTransferChooseUser } from '#/components/navigationConfig'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

export const transferMode = observable({ talkFirst: true })
const transferTo = (id: string) =>
  transferWithToast(id, !transferMode.talkFirst)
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
  renderUserSelectionMode = () => {
    const { displayUsers } = ctx.user.filterUser(this.txtSearch, true)
    if (this.txtSearch && !displayUsers.some(s => s.data.length)) {
      return renderNoResults()
    }
    return (
      <ContactSectionList
        sectionListData={displayUsers}
        onTransfer={transferTo}
      />
    )
  }
  renderAllUserMode = () => {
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
      return renderNoResults()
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
        sections={groups}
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

    return (
      <Layout
        onBack={ctx.nav.backToPageCallManage}
        backLabel={ctx.call.getOngoingCall()?.getDisplayName()}
        // a list inside the page ScrollView draws every row and freezes the page at 100+ users
        noScroll
        title={intl`Transfer to`}
        segment={[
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
        ]}
        segmentHint={
          talkFirst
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
            onPress: ctx.nav.goToPageCallTransferDial,
          },
        }}
      >
        {isUserSelectionMode
          ? this.renderUserSelectionMode()
          : this.renderAllUserMode()}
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
    onPress={() => transferTo(item.number)}
  />
))
