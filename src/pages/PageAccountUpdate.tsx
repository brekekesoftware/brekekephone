import { observer } from 'mobx-react'
import type { FC } from 'react'

import { AccountCreateForm } from '#/components/AccountCreateForm'
import { signInFromForm } from '#/pages/PageAccountCreate'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { setAccountPush } from '#/utils/setAccountPush'

export const PageAccountUpdate: FC<{
  id: string
  // opened because the PBX refused this form's sign-in: the refused banner shows
  // above the fields and the button signs in again, like the design
  refused?: boolean
  missingPassword?: boolean
}> = observer(props => (
  <AccountCreateForm
    missingPassword={props.missingPassword}
    onBack={ctx.nav.backToPageAccountSignIn}
    onSave={
      props.refused
        ? signInFromForm
        : (p: Account) => {
            const old = ctx.account.accountsMap[props.id]
            const push =
              !!old &&
              typeof p.pushNotificationEnabled === 'boolean' &&
              p.pushNotificationEnabled !== old.pushNotificationEnabled
            // push goes the way the old list switch went (MFA prompt when needed)
            const saved = ctx.account.upsertAccount(
              push
                ? { ...p, pushNotificationEnabled: old.pushNotificationEnabled }
                : p,
              { allowPnMfaPrompt: true, blockUi: true },
            )
            if (push) {
              void saved.then(() =>
                setAccountPush(old, p.pushNotificationEnabled),
              )
            }
            ctx.nav.backToPageAccountSignIn()
          }
    }
    submitLabel={props.refused ? intl`Sign in` : undefined}
    refused={props.refused}
    onRemove={
      props.refused
        ? undefined
        : () => {
            const a = ctx.account.accountsMap[props.id]
            RnAlert.prompt({
              title: intl`Remove this account?`,
              message: `${a?.pbxUsername} · ${a?.pbxHostname}`,
              confirmText: intl`Remove account`,
              danger: true,
              onConfirm: () => {
                ctx.account.removeAccount(props.id)
                ctx.nav.backToPageAccountSignIn()
              },
            })
          }
    }
    // design account-update: the title is the account itself
    title={
      props.refused
        ? intl`Sign in`
        : [
            ctx.account.accountsMap[props.id]?.pbxUsername,
            ctx.account.accountsMap[props.id]?.pbxTenant,
          ]
            .filter(Boolean)
            .join(' · ')
    }
    updating={ctx.account.accountsMap[props.id]}
  />
))
