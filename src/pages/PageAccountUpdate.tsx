import { observer } from 'mobx-react'
import type { FC } from 'react'

import { AccountCreateForm } from '#/components/AccountCreateForm'
import { signInFromForm } from '#/pages/PageAccountCreate'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

export const PageAccountUpdate: FC<{
  id: string
  // opened because the PBX refused this form's sign-in: the refused banner shows
  // above the fields and the button signs in again, like the design
  refused?: boolean
}> = observer(props => (
  <AccountCreateForm
    onBack={ctx.nav.backToPageAccountSignIn}
    onSave={
      props.refused
        ? signInFromForm
        : (p: Account) => {
            ctx.account.upsertAccount(p, {
              allowPnMfaPrompt: true,
              blockUi: true,
            })
            ctx.nav.backToPageAccountSignIn()
          }
    }
    submitLabel={props.refused ? intl`Sign in` : undefined}
    refused={props.refused}
    title={props.refused ? intl`Sign in` : intl`Update Account`}
    updating={ctx.account.accountsMap[props.id]}
  />
))
