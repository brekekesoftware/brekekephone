import { AccountCreateForm } from '#/components/AccountCreateForm'
import { isWeb } from '#/config'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { permForCall } from '#/utils/permissions'

// design: the first-run form is "Sign in" and its button saves and signs in at once
export const signInFromForm = async (p: Account) => {
  await ctx.account.upsertAccount(p, { allowPnMfaPrompt: true })
  const a = ctx.account.accountsMap[p.id] || p
  if (!(await permForCall(a.pushNotificationEnabled))) {
    ctx.nav.backToPageAccountSignIn()
    return
  }
  ctx.auth.signInFromFormId = a.id
  if (ctx.auth.signedInId === a.id) {
    // fixed after a refused sign-in: try this account again
    ctx.auth.reconnectPbx()
    ctx.nav.goToPageIndex()
    return
  }
  ctx.auth.signIn(a)
  if (!isWeb) {
    ctx.call.endCallKeepAllCalls()
  }
}

export const PageAccountCreate = () => (
  <AccountCreateForm
    onBack={ctx.nav.backToPageAccountSignIn}
    onSave={signInFromForm}
    submitLabel={intl`Sign in`}
    title={ctx.account.accounts.length ? intl`New Account` : intl`Sign in`}
  />
)
