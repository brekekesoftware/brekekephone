import { observer } from 'mobx-react'
import { Component } from 'react'

import { mdiPhone, mdiVoicemail } from '#/assets/icons'
import { UserItem } from '#/components/ContactUserItem'
import { Layout } from '#/components/Layout'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

@observer
export class PageVoicemail extends Component {
  render() {
    return (
      <Layout
        menu='recents'
        onBack={ctx.nav.backToPageCallRecents}
        backLabel={intl`Recents`}
        title={intl`Voicemail`}
      >
        <UserItem
          isRecentCall
          name={intl`Call voicemail`}
          subIcon={mdiVoicemail}
          subText={
            ctx.call.newVoicemailCount
              ? intl`${ctx.call.newVoicemailCount} new messages`
              : intl`No new messages`
          }
          iconFuncs={[() => ctx.call.startCall('8')]}
          icons={[mdiPhone]}
          loadings
        />
      </Layout>
    )
  }
}
