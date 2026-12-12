import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { checkPermForCall } from '#/utils/permissions'

// turn push on/off for a saved account (signed out), with the MFA prompt when
// the PBX has no device token yet; was the switch of the old signed-out card
export const setAccountPush = async (a: Account, e: boolean) => {
  if (ctx.account.pnSyncLoadingMap[a.id]) {
    console.log(
      `PN MFA debug: toggle ignored user=${a.pbxUsername} reason=sync-loading`,
    )
    return
  }
  if (e && !(await checkPermForCall(true, true))) {
    return
  }
  // offline: the sync would silently fail
  if (ctx.auth.hasInternetConnected === false) {
    ctx.toast.internet()
    return
  }
  const needsMFA = e && !ctx.account.findDataSync(a)?.palParams?.device_token
  console.log(`PN MFA debug: toggle user=${a.pbxUsername} needsMFA=${needsMFA}`)
  if (needsMFA) {
    ctx.account.pendingPnAccountId = a.id
    ctx.account.pendingPnEnabled = e
    ctx.pnToken.sync(a, { allowMfaPrompt: true, blockUi: true })
    return
  }
  ctx.account.upsertAccount(
    { id: a.id, pushNotificationEnabled: e },
    { blockUi: true },
  )
}
