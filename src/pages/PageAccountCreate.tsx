import { AccountCreateForm } from '#/components/AccountCreateForm'
import { isWeb } from '#/config'
import type { Account } from '#/stores/accountStore'
import { leaveSignInForm } from '#/stores/AuthPBX'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { permForCall } from '#/utils/permissions'

const signInFormTimeout = 30000
let formTimer = 0

// design: the first-run form is "Sign in" and its button saves and signs in at once
export const signInFromForm = async (p: Account) => {
  await ctx.account.upsertAccount(p, { allowPnMfaPrompt: true })
  const a = ctx.account.accountsMap[p.id] || p
  if (!(await permForCall(a.pushNotificationEnabled))) {
    ctx.nav.backToPageAccountSignIn()
    return
  }
  ctx.auth.signInFromFormId = a.id
  // the form waits for the PBX answer (AuthPBX leaves it); if none comes (PBX not
  // tried, e.g. signed in from another place), go to Recents where the banner says why
  BackgroundTimer.clearTimeout(formTimer)
  formTimer = BackgroundTimer.setTimeout(() => {
    if (ctx.auth.signInFromFormId === a.id) {
      leaveSignInForm(true)
    }
  }, signInFormTimeout)
  if (ctx.auth.signedInId === a.id) {
    // fixed after a refused sign-in: try this account again
    ctx.auth.reconnectPbx()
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
    title={ctx.account.accounts.length ? intl`New account` : intl`Sign in`}
  />
)
