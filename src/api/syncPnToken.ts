import { AppState } from 'react-native'

import { PBX } from '#/api/pbx'
import { PnCommand, PnServiceId } from '#/api/pnConfig'
import { updatePhoneIndex } from '#/api/updatePhoneIndex'
import type { PbxGetProductInfoRes } from '#/brekekejs'
import { isAndroid, isIos, isWeb } from '#/config'
import type { Account } from '#/stores/accountStore'
import { ctx } from '#/stores/ctx'
import { compareSemVer } from '#/stores/debugStore'
import { RnLoading } from '#/stores/RnLoading'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { isMFASupported } from '#/utils/mfaUtils'
import { skipPnSync } from '#/utils/pnSyncPick'
import { PushNotification } from '#/utils/PushNotification'
import { toBoolean } from '#/utils/string'

export const getLpcServerFromConfig = (
  c?: PbxGetProductInfoRes,
): { available: boolean; optional: boolean } => {
  if (!c) {
    return { available: false, optional: false }
  }
  const lpcPort = parseInt(c['webphone.lpc.port'] || '0', 10)
  const tlsKeyHash = c['webphone.lpc.keyhash'] || ''
  if (lpcPort && !tlsKeyHash) {
    console.warn(
      'webphone.lpc.port is present but empty webphone.lpc.keyhash, thus lpc is disabled since we dont allow non-tls lpc connection',
    )
  }
  return {
    available: !!(lpcPort && tlsKeyHash),
    optional: toBoolean(c['webphone.lpc.pn']),
  }
}

const syncPnTokenWithoutCatch = async (
  p: Account,
  {
    allowMfaPrompt,
    noUpsert,
    reportFail,
  }: Pick<SyncPnTokenOption, 'allowMfaPrompt' | 'noUpsert'> & {
    // board app-error: the push switch caller shows 'Could not change push notification'
    // and puts the switch back, so it must hear about a failure instead of a quiet return
    reportFail?: boolean
  },
) => {
  console.log('PN sync debug: syncPnTokenWithoutCatch')

  if (isWeb) {
    // TODO: should be implemented by now
    console.log('PN sync debug: not implemented yet on web browser')
    return
  }

  if (!p.pbxUsername) {
    console.log('PN sync debug: invalid data')
    return
  }

  const pendingPnEnabled =
    allowMfaPrompt &&
    ctx.account.pendingPnAccountId === p.id &&
    ctx.account.pendingPnEnabled !== undefined
      ? ctx.account.pendingPnEnabled
      : undefined
  let pnEnabled =
    !ctx.auth.pbxLoginFromAnotherPlace && p.pushNotificationEnabled
  if (pendingPnEnabled !== undefined) {
    pnEnabled = pendingPnEnabled
  }

  console.log(
    `PN sync debug: trying to turn ${pnEnabled ? 'on' : 'off'} PN for account ${
      p.pbxUsername
    }`,
  )
  if (!ctx.account.hasPnSyncCredential(p)) {
    console.log('PN sync debug: skip sync because account has no credential')
    return
  }
  if (
    AppState.currentState === 'active' &&
    pnEnabled &&
    isMFASupported() &&
    ctx.account.isAccountInMFA(p) &&
    ctx.call.calls.length === 0
  ) {
    console.log('PN sync debug: MFA verification pending')
    pnEnabled = false
  }

  const pbx = new PBX()
  pbx.isMainInstance = false
  const disconnectPbx = (success?: boolean) => {
    console.log(
      `PN sync debug: pbx disconnect by syncPnToken success=${success} noUpsert=${noUpsert}`,
    )
    pbx.disconnect()
    if (success && !noUpsert && p.id) {
      ctx.account.upsertAccount({
        id: p.id,
        pushNotificationEnabledSynced: true,
      })
    }
  }

  try {
    const success = await pbx.connect(p, false, true, !!allowMfaPrompt)
    if (!success) {
      console.log('PN sync debug: failed to connect to pbx')
      if (reportFail && !pbx.connectStoppedByMfa) {
        // the catch below disconnects and passes it on
        throw new Error('Network request failed')
      }
      return disconnectPbx()
    }

    const webPhone = await updatePhoneIndex(p, pbx)
    if (!webPhone) {
      console.log('PN sync debug: can not find webphone')
      return disconnectPbx()
    }

    const username = webPhone.id
    let t = await PushNotification.getToken()
    let tvoip = t
    if (isIos) {
      tvoip = await PushNotification.getVoipToken()
      if (!tvoip) {
        throw new Error('PN sync debug: empty ios voip PN token')
      }
      if (!t) {
        // TODO: pn token empty when dev app refresh?
        console.error('PN sync debug: empty ios PN token')
        t = tvoip
      }
    }
    if (!t) {
      throw new Error('PN sync debug: Empty PN token')
    }

    const c = await pbx.getConfig()
    if (!c) {
      console.error('PN sync debug: empty getProductInfo')
      return
    }
    const pnmanageNew = compareSemVer(c.version, '3.14.5') >= 0
    console.log(
      `PN sync debug: pbx version=${c.version} pnmanageNew=${pnmanageNew}`,
    )

    const params = {
      username,
      device_id: t,
    }
    const cloudServiceId = isAndroid ? PnServiceId.fcm : PnServiceId.apns
    const newParams = pnmanageNew
      ? {
          ...params,
          command: pnEnabled ? PnCommand.set : PnCommand.remove,
          service_id: [cloudServiceId],
          pnmanageNew: true,
          device_id_voip: tvoip,
        }
      : undefined

    const lpcPort = parseInt(c['webphone.lpc.port'] || '0', 10)
    const tlsKeyHash = c['webphone.lpc.keyhash'] || ''
    const lpcPn = toBoolean(c['webphone.lpc.pn'])
    const lpcServer = getLpcServerFromConfig(c)
    // remember what the server offers so the signed out account settings form can
    // describe it without a pbx connection
    await ctx.account.updateLpcServerToAccountData(p, lpcServer)

    // the android lpc foreground service is opt in. when the user has not opted in
    // we register cloud push only, exactly as if the server had no lpc config.
    // ios is unaffected: there lpc is os-gated by ssid and has no visible cost
    const lpcUserOn = isAndroid ? !!p.lpcEnabled : true
    // if lpc is enabled pnmanageNew must be true
    // since lpc is only available in pbx 3.14.5 and above
    if (!lpcServer.available || !newParams || !lpcUserOn) {
      BrekekeUtils.disableLPC()
      if (newParams) {
        // lpc does not run on this path: either the user opted out of it or push is off
        // entirely, so any lpc registration from an earlier sync has to go too. and on
        // an lpc only server (webphone.lpc.pn off) there is no fallback to cloud push -
        // registering fcm here would push despite the admin having disabled it
        if (lpcServer.available && (!lpcServer.optional || !pnEnabled)) {
          newParams.command = PnCommand.remove
          newParams.service_id = [PnServiceId.lpc, cloudServiceId]
        }
        await pbx.pnmanage(newParams)
      } else {
        // backward compatibility
        const fn = isAndroid
          ? pnEnabled
            ? pbx.setFcmPnToken
            : pbx.removeFcmPnToken
          : pnEnabled
            ? pbx.setApnsToken
            : pbx.removeApnsToken
        const promises = [fn(params)]
        if (!isAndroid) {
          promises.push(fn({ ...params, device_id: tvoip, voip: true }))
        }
        await Promise.all(promises)
      }
      return disconnectPbx(true)
    }

    const remoteSsids =
      c['webphone.lpc.wifi']
        ?.split(',')
        .map(w => w.trim())
        .filter(w => w) || []
    const localSsid = ''

    console.log('PN sync debug: lpc data', {
      pnmanageNew,
      lpcPort,
      remoteSsids,
      localSsid,
      tlsKeyHash,
      lpcPn,
      t,
      tvoip,
    })
    if (pnEnabled) {
      BrekekeUtils.enableLPC(
        t,
        tvoip,
        username,
        p.pbxHostname,
        lpcPort,
        remoteSsids,
        localSsid,
        tlsKeyHash,
      )
    } else {
      BrekekeUtils.disableLPC()
    }
    // webphone.lpc.pn is off: lpc is the only transport, so actively remove any cloud
    // push registration a previous sync may have left behind before setting lpc
    if (!lpcPn && pnEnabled) {
      await pbx.pnmanage({
        ...newParams,
        command: PnCommand.remove,
        service_id: [cloudServiceId],
      })
    }
    newParams.service_id = [PnServiceId.lpc]
    // when turning everything off, remove cloud push too, not just lpc
    if (lpcPn || !pnEnabled) {
      newParams.service_id.push(cloudServiceId)
    }
    await pbx.pnmanage(newParams)
    return disconnectPbx(true)
  } catch (err) {
    console.error('PN sync debug: catch error:', err)
    disconnectPbx()
    if (reportFail) {
      throw err
    }
    return
  }
}

export interface SyncPnTokenOption {
  allowMfaPrompt?: boolean
  blockUi?: boolean
  noUpsert?: boolean
  onError?: (err: Error) => void
}

const syncPnToken = async (p: Account, o: SyncPnTokenOption = {}) => {
  if (ctx.account.pnSyncLoadingMap[p.id]) {
    console.log('PN sync debug: sync is loading')
    return
  }
  ctx.account.pnSyncLoadingMap[p.id] = true
  if (o.blockUi) {
    RnLoading.show()
  }
  try {
    await syncPnTokenWithoutCatch(p, { ...o, reportFail: !!o.onError }).catch(
      (err: Error) => {
        if (o.onError) {
          o.onError(err)
          return
        }
        console.error(
          `Failed to sync Push Notification settings for ${p.pbxUsername}`,
          err,
        )
      },
    )
  } finally {
    ctx.account.pnSyncLoadingMap[p.id] = false
    if (o.blockUi) {
      RnLoading.hide()
    }
  }
}

const syncPnTokenForAllAccounts = async (o?: { tokenChanged?: boolean }) => {
  ctx.account.accounts.forEach(a => {
    // a failed or skipped sync now must still send the new token on the next foreground sync
    if (o?.tokenChanged && a.pushNotificationEnabled) {
      a.pushNotificationEnabledSynced = false
    }
    if (skipPnSync(a, !!o?.tokenChanged)) {
      return
    }
    if (ctx.account.isAccountInMFA(a)) {
      return
    }
    if (ctx.account.needsMFAForPnSync(a)) {
      return
    }
    // Skip if user just cancelled MFA for this account — prevents
    // checkMFAForSyncPnToken from triggering a new mfa/start immediately.
    if (ctx.mfa.wasCancelled && ctx.mfa.cancelledAccountId === a.id) {
      return
    }
    syncPnToken(a)
  })
  if (o?.tokenChanged) {
    ctx.account.saveAccountsToLocalStorageDebounced()
  }
}

const m = {
  sync: syncPnToken,
  syncForAllAccounts: syncPnTokenForAllAccounts,
}
ctx.pnToken = m

export type SyncPnToken = typeof m
