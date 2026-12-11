import { observer } from 'mobx-react'
import { Component } from 'react'

import { mdiChat } from '#/assets/icons'
import { ListWebchats } from '#/components/ChatListWebchats'
import { EmptyState } from '#/components/EmptyState'
import { Layout } from '#/components/Layout'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

@observer
export class PageWebChat extends Component {
  render() {
    const arr = ctx.chat.groups.filter(group => group.webchat)
    return (
      <Layout
        description={intl`UC recent active chat`}
        // no menu: a group chat starts from the Chat tab; web chats start on the website
        menu='contact'
        subMenu='webchat'
        title={intl`Contacts`}
      >
        {!arr.length && (
          <EmptyState
            icon={mdiChat}
            title={intl`No web chats`}
            help={intl`Chats from your website show here.`}
          />
        )}
        <ListWebchats datas={arr} />
      </Layout>
    )
  }
}
