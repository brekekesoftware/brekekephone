import EventEmitter from 'eventemitter3'
import { debounce, random } from 'lodash'
import { observable } from 'mobx'
import RNCallKeep from 'react-native-callkeep'
import { v4 as newUuid } from 'uuid'
import validator from 'validator'

import {
  addFromNumberNonce,
  hasPbxTokenTobeRepalced,
  isCustomPageUrlBuilt,
  replaceFromNumberUsingParam,
  replacePbxToken,
  replacePbxTokenUsingSessParam,
  replaceUrlWithoutPbxToken,
} from '#/api/customPage'
import { parseCallParams, parsePalParams } from '#/api/parseParamsWithPrefix'
import type { PnParams, PnParamsNew } from '#/api/pnConfig'
import { PnCommand, PnServiceId } from '#/api/pnConfig'
import { suppressErr } from '#/api/suppressErr'
import type {
  PalMethodParams,
  Pbx,
  PbxCustomPage,
  PbxEvent,
  PbxPal,
  PbxResourceLine,
  Request,
} from '#/brekekejs'
import {
  bundleIdentifier,
  fcmApplicationId,
  isAndroid,
  isIos,
  isWeb,
  retryInterval,
} from '#/config'
import { embedApi } from '#/embed/embedApi'
import { isEmbed } from '#/embed/polyfill'
import type { Account } from '#/stores/accountStore'
import { getAccountUniqueId } from '#/stores/accountStore'
import { hasRingingCallWithSipPn } from '#/stores/AuthSIP'
import type { PbxUser, Phonebook } from '#/stores/contactStore'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import {
  markDeviceTokenSignedIn,
  shouldDropDeviceTokenOn500,
} from '#/utils/deviceToken500'
import { jsonSafe } from '#/utils/jsonSafe'
import {
  clearClosedBeforeOpen,
  isClosedBeforeOpenRejected,
} from '#/utils/loginSocketCut'
import { isMFASupported } from '#/utils/mfaUtils'
import { encodeParkNumber } from '#/utils/parkNumber'
import { toBoolean } from '#/utils/string'
import { waitTimeout } from '#/utils/waitTimeout'

// ----------------------------------------------------------------------------
// parse resource line data
const parseResourceLines = (l: string | undefined) => {
  if (!l) {
    ctx.auth.resourceLines = []
    return
  }
  const lines = l.split(',')
  const resourceLines: PbxResourceLine[] = []
  lines.forEach(line => {
    if (line.includes(':')) {
      const [key, value] = line.split(':')
      if (key) {
        resourceLines.push({ key: key.trim(), value: value.trim() })
      }
    } else if (line) {
      resourceLines.push({ key: line.trim(), value: line.trim() })
    }
  })
  // remove duplicate value
  ctx.auth.resourceLines = resourceLines.filter((item, index) => {
    const nextItem = resourceLines.find(
      (next, nextIndex) => nextIndex > index && next.value === item.value,
    )
    return !nextItem
  })
}

// ----------------------------------------------------------------------------
// custom page url utils
// need to place them here to avoid circular dependencies

const parseListCustomPage = () => {
  const c = ctx.auth.pbxConfig
  if (!c) {
    return
  }
  const results: PbxCustomPage[] = []
  Object.keys(c).forEach(k => {
    if (!k.startsWith('webphone.custompage')) {
      return
    }
    const parts = k.split('.')
    const id = `${parts[0]}.${parts[1]}`
    if (results.some(item => item.id === id)) {
      return
    }
    let url = c[`${id}.url`]
    if (!url || !validator.isURL(url)) {
      // ignore if not url
      console.log(`CustomPage debug: ${url} is not valid url`)
      return
    }
    url = addFromNumberNonce(url)
    const title = c[`${id}.title`]?.trim() || intl`PBX user settings`
    const pos = c[`${id}.pos`]?.trim() || 'setting,right,1'
    const incoming = c[`${id}.incoming`]?.trim()
    results.push({
      id,
      url,
      title,
      pos,
      incoming,
    })
  })
  results.sort((a, b) => {
    const aOrder = parseInt(a.pos.split(',')[2])
    const bOrder = parseInt(b.pos.split(',')[2])
    const normalizedA = Number.isNaN(aOrder) ? Number.MAX_SAFE_INTEGER : aOrder
    const normalizedB = Number.isNaN(bOrder) ? Number.MAX_SAFE_INTEGER : bOrder
    return normalizedA - normalizedB || a.id.localeCompare(b.id)
  })
  ctx.auth.setCustomPages(results)
}

const buildCustomPageUrl = async (url: string) => {
  const ca = ctx.auth.getCurrentAccount()
  if (!ca) {
    return url
  }
  url = replaceUrlWithoutPbxToken(
    url,
    ctx.intl.locale,
    ca.pbxTenant,
    ca.pbxUsername,
  )
  if (!hasPbxTokenTobeRepalced(url)) {
    return url
  }
  const r = await ctx.pbx.getPbxToken()
  return r?.token ? replacePbxToken(url, r.token) : url
}

const rebuildCustomPageUrlNonce = (url: string) =>
  replaceFromNumberUsingParam(url, random(1, 1000000, false))

const rebuildCustomPageUrlPbxToken = async (url: string) => {
  url = rebuildCustomPageUrlNonce(url)
  const r = await ctx.pbx.getPbxToken()
  return r?.token ? replacePbxTokenUsingSessParam(url, r.token) : url
}

// ----------------------------------------------------------------------------
// actual pbx class
type SyncMfaResult = 'continue' | 'stop'

export class PbxLoginRejectedError extends Error {}

const getWsFailureReason = (e: any) =>
  typeof e === 'string' ? e : e?.reason || e?.message || ''

const isWsLoginRejected = (e: any) =>
  /HTTP 101|bad response code|invalid http|\b(401|403|500)\b/i.test(
    getWsFailureReason(e),
  )

export class PBX extends EventEmitter {
  client?: Pbx
  isMainInstance = true
  // a push sync connect that the 2-step check stopped (code cancelled, no PAL client):
  // syncPnToken does not report it as a failure (no error sheet)
  connectStoppedByMfa = false

  private pendingRequests: Request<keyof PbxPal>[] = []
  private requests: Request<keyof PbxPal>[] = []
  private MAX_RETRY = 3
  @observable accessor retryingRequests: string[] = []

  private readonly methodsWithRetry: readonly (keyof Pbx)[] = [
    'hold',
    'unhold',
    'getPhoneAppliContact',
  ]

  // boards contacts-pb-save-failed / -delete-failed: these say their own failure,
  // no 'Internet connection failed' toast on top
  private readonly methodsWithOwnToast: readonly (keyof Pbx)[] = [
    'setContact',
    'deleteContact',
  ]

  private generateRequestId = (): string => newUuid()
  isPalTimeoutError = (err: unknown): boolean => {
    if (!err || typeof err !== 'object') {
      return false
    }
    const code = (err as any).code
    const message = String((err as any).message || '')
    return (
      code === -1 || // ERROR_TIMEOUT
      code === -2 || // ERROR_DISCONNECTED
      /timeout/i.test(message) ||
      /disconnected/i.test(message) ||
      /connection reset/i.test(message)
    )
  }

  cancelRequest = (requestId: string): boolean => {
    const index = this.pendingRequests.findIndex(req => req.id === requestId)
    if (index !== -1) {
      const request = this.pendingRequests[index]
      this.pendingRequests.splice(index, 1)
      request.cancelled = true
      request.reject(this.msgErrorCancelRequest(request))
      return true
    }
    const index2 = this.requests.findIndex(req => req.id === requestId)
    if (index2 !== -1) {
      const request = this.requests[index2]
      this.requests.splice(index2, 1)
      request.cancelled = true
      request.reject(this.msgErrorCancelRequest(request))
      return true
    }
    return false
  }
  removeRequest = (requestId: string) => {
    const index = this.requests.findIndex(req => req.id === requestId)
    if (index !== -1) {
      this.requests.splice(index, 1)
      return true
    }
    return false
  }
  private msgErrorCancelRequest = (request: Request<keyof PbxPal>) =>
    new Error(`${request.method} request cancelled by user`)
  private palRequestWithRetry = <K extends keyof PbxPal>(
    method: K,
    ...params: PalMethodParams<K>
  ): {
    promise: Promise<Parameters<Parameters<PbxPal[K]>[1]>[0]>
    requestId: string
  } => {
    const requestId = this.generateRequestId()
    if (method === 'hold' || method === 'unhold') {
      this.supersedeHold(params[0] as { tenant?: string; tid?: string })
    }
    const promise = new Promise((resolve, reject) => {
      const rq = {
        id: requestId,
        method,
        params,
        resolve,
        reject,
        retryCount: 0,
        cancelled: false,
      }
      if (!this.client) {
        this.pendingRequests.push(rq)
        return
      }
      this.requests.push(rq)
      const client = this.client
      client
        .call_pal(method, ...params)
        .then(result => {
          const request = this.pendingRequests.find(req => req.id === requestId)
          if (request?.cancelled) {
            reject(this.msgErrorCancelRequest(request))
          } else {
            resolve(result)
            this.removeRequest(requestId)
          }
        })
        .catch(err => {
          if (this.isPalTimeoutError(err) && (rq as Request<K>).superseded) {
            resolve(false)
            this.removeRequest(requestId)
          } else if (this.isPalTimeoutError(err)) {
            this.pendingRequests.push(rq)
            this.retryIfReplaced(client)
          } else {
            reject(err)
            this.removeRequest(requestId)
          }
        })
    })
    return { promise, requestId }
  }
  // the new PAL may have run its retries before this request got back into the
  // queue: nothing else would send it
  private retryIfReplaced = (used?: unknown) => {
    if (
      this.client &&
      used !== this.client &&
      ctx.auth.pbxState === 'success'
    ) {
      this.retryRequests()
    }
  }
  // a hold or unhold that timed out is sent again later (retryRequests), so the
  // auto-hold after a push call answer could reach the pbx after the user's
  // unhold and hold the call again (iOS). a newer hold/unhold of the same
  // talker drops the older one: it resolves false, so no state changes
  private supersedeHold = (p?: { tenant?: string; tid?: string }) => {
    const same = (r: Request<keyof PbxPal>) =>
      (r.method === 'hold' || r.method === 'unhold') &&
      r.params[0]?.tenant === p?.tenant &&
      r.params[0]?.tid === p?.tid
    this.requests.filter(same).forEach(r => {
      r.superseded = true
    })
    this.pendingRequests = this.pendingRequests.filter(r => {
      if (!same(r)) {
        return true
      }
      r.superseded = true
      r.resolve(false as never)
      this.removeRequest(r.id)
      return false
    })
  }
  retryRequests = () => {
    while (this.pendingRequests.length > 0) {
      const request = this.pendingRequests.shift()
      if (!request) {
        continue
      }
      if (request.cancelled) {
        request.reject(this.msgErrorCancelRequest(request))
        continue
      }
      if (request.superseded) {
        request.resolve(false as never)
        this.removeRequest(request.id)
        continue
      }
      if (request.retryCount >= this.MAX_RETRY) {
        const errorMsg = new Error('Maximum number of retries reached')
        request.reject(errorMsg)
        // show error message only when MAX_RETRY is reached
        if (!suppressErr(errorMsg)) {
          ctx.toast.internet(errorMsg)
        }

        this.emit('pal-retry-end', request)
        continue
      }
      const params = request?.params as PalMethodParams<typeof request.method>
      this.emit('pal-retrying', request)
      const client = this.client
      client
        ?.call_pal(request.method, ...params)
        .then(result => {
          this.emit('pal-retry-end', request)
          if (request.cancelled) {
            request.reject(this.msgErrorCancelRequest(request))
          } else {
            request.resolve(result)
          }
        })
        .catch(err => {
          this.emit('pal-retry-end', request)
          if (request.cancelled) {
            request.reject(this.msgErrorCancelRequest(request))
            return
          }
          if (this.isPalTimeoutError(err)) {
            request.retryCount++
            setTimeout(() => {
              this.pendingRequests.push(request)
              this.retryIfReplaced(client)
            }, retryInterval)
          } else {
            request.reject(err)
          }
        })
    }
  }
  // === end handle cache and retry requests
  private pingIntervalId: number | undefined = undefined
  private pingActivityAt = 0
  private getPingInterval = () => {
    const config = ctx.auth.pbxConfig
    const t = Math.round(Number(config?.['webphone.pal.ping_interval']))
    if (!t || t <= 5000) {
      return 20000
    }
    return t
  }
  private getPingTimeout = () => {
    const config = ctx.auth.pbxConfig
    const t = Math.round(Number(config?.['webphone.pal.ping_timeout']))
    if (!t || t <= 5000) {
      return 30000
    }
    return t
  }
  private startPingInterval = () => {
    if (!this.isMainInstance) {
      return
    }
    this.stopPingInterval()
    this.pingIntervalId = BackgroundTimer.setInterval(() => {
      if (ctx.auth.pbxLoginFromAnotherPlace) {
        this.stopPingInterval()
        return
      }
      this.ping()
    }, this.getPingInterval())
  }
  private stopPingInterval = () => {
    if (!this.isMainInstance) {
      return
    }
    if (this.pingIntervalId) {
      clearInterval(this.pingIntervalId)
      this.pingIntervalId = undefined
      this.pingActivityAt = 0
    }
  }
  ping = debounce(
    () => {
      // connect() publishes this.client before awaiting probeServer and only assigns
      // call_pal after it. checking call_pal (not just this.client) is what keeps a ping
      // in that window from throwing into its caller - see onCallKeepDidDisplayIncomingCall
      if (!this.client?.call_pal || !this.isMainInstance) {
        return
      }
      const d = Date.now() - this.pingActivityAt
      if (d > this.getPingTimeout()) {
        this.client.call_pal('ping')
      }
    },
    10000,
    {
      maxWait: 10000,
      leading: true,
      trailing: true,
    },
  )

  private checkTimeoutToReconnectPbx = async (
    err: Error | true,
    method: keyof Pbx,
  ) => {
    if (err === true) {
      return
    }
    const isPingMethod = method === 'ping'
    const isRetryableError = this.isPalTimeoutError(err)
    const hasRetryMethod = this.methodsWithRetry.includes(method)
    const shouldHideError =
      this.methodsWithOwnToast.includes(method) ||
      (isRetryableError && hasRetryMethod)

    if (!isPingMethod && !suppressErr(err) && !shouldHideError) {
      ctx.toast.internet(err)
    }

    if (isRetryableError) {
      ctx.authPBX.dispose()
      if (isPingMethod && !shouldHideError) {
        ctx.toast.internet()
      }
      // wait for 1 second to ensure PBX is fully stopped and Mobx reactions cleared
      await waitTimeout(1000)
      ctx.authPBX.auth()
      return
    }

    this.pingActivityAt = Date.now()
  }

  private restartLoginAfterMfaDrop = async () => {
    // the PBX keeps the MFA session across sockets: the re-login resumes it, no new code mail
    ctx.mfa.connectionLost = true
    // grows the AuthPBX wait when the socket drops again and again
    ctx.auth.pbxTotalFailure += 1
    ctx.authPBX.dispose()
    await waitTimeout(1000)
    ctx.authPBX.auth()
  }

  private wrapListenersWithLog = <T extends (...args: any[]) => void>(
    name: string,
    listener: T,
  ): T =>
    ((...args: any[]) => {
      if (this.isMainInstance) {
        console.log(`PAL event triggered: ${name}, args:`, ...args)
        this.pingActivityAt = Date.now()
      }
      return listener(...args)
    }) as T
  private logMainInstance = (message: string, ...args: any[]) => {
    if (!this.isMainInstance) {
      return
    }
    console.log(message, ...args)
  }

  // wait auth state to be success
  private connectTimeoutId = 0
  // Skip the Android server-availability probe on the reconnect right after a same-host
  // account switch (server was just reachable) to avoid the probe WebSocket wedging the
  // bridge amid the teardown storm. Set by authStore.signInByNotification, consumed once;
  // other reconnects still probe (BUG-1238).
  skipProbeOnce = false
  private probeVerifiedUri: string | undefined = undefined
  connect = async (
    a: Account,
    palParamUserReconnect?: boolean,
    forSyncPnToken?: boolean,
    allowMfaPromptForPnSync = false,
  ): Promise<boolean> => {
    console.log('PBX PN debug: call pbx.connect')
    if (this.client) {
      console.warn('PAL client already connected, ignore...')
      return true
    }

    const d = await ctx.account.findDataWithDefault(a)
    const oldPalParamUser = d.palParams?.['user']
    const wsUri = `wss://${a.pbxHostname}:${a.pbxPort}/pbx/ws`
    const auth = a.pbxPasswordHash
      ? {
          login_password_md5: a.pbxPasswordHash,
          secure_login_password: true,
        }
      : {
          login_password: a.pbxPassword,
          secure_login_password: false,
        }
    const sentDeviceToken: string | undefined = d.palParams?.device_token
    const client = window.Brekeke.pbx.getPal(wsUri, {
      tenant: a.pbxTenant,
      login_user: a.pbxUsername,
      ...(forSyncPnToken ? {} : { phone_idx: a.pbxPhoneIndex }),
      _wn: d.accessToken,
      park: (a.parks || []).map(encodeParkNumber),
      voicemail: 'self',
      status: true,
      phonetype: 'webphone',
      callrecording: 'self',
      ...d.palParams,
      ...embedApi._palParams,
      ...auth,
      // doc: From the version 2.14.x, please add ctype=2 to the URL for PAL.
      // (If you receive webphone.pal.param.ctype=<something>, it should be overwritten.)
      ctype: 2,
    })
    this.client = client
    client.debugLevel = 2
    // Check server availability before login (Android only), unless this reconnect
    // immediately follows a same-host account switch (server just verified) (BUG-1238).
    // also skip while a pn call is ringing: that pn came from this pbx moments ago, so the
    // probe only adds ~1.4s to the critical path of answering the call
    const skipProbe =
      (this.skipProbeOnce && this.probeVerifiedUri === wsUri) ||
      hasRingingCallWithSipPn()
    this.skipProbeOnce = false
    if (isAndroid && !skipProbe) {
      if (!(await this.probeServer(wsUri))) {
        this.logMainInstance('PAL Server not ready - aborting login')
        this.disconnect()
        return false
      }
      this.logMainInstance('PAL Server available - proceeding with login')
    }
    const mfaAllowedMethods = [
      'mfa/start',
      'mfa/check',
      'mfa/delete',
      'device_token/create',
      'device_token/check',
      'device_token/delete',
      'getProductInfo',
      'ping',
    ]
    client.call_pal = (method: keyof Pbx, params?: object) =>
      new Promise((resolve, reject) => {
        const ca = ctx.auth.getCurrentAccount()
        if (
          ca &&
          ctx.account.isAccountInMFA(ca) &&
          !mfaAllowedMethods.includes(method)
        ) {
          return reject(new Error(`PAL call blocked during MFA: ${method}`))
        }
        const start = Date.now()
        this.logMainInstance(
          `PAL call start, method: ${method}, params:`,
          params,
        )
        const f = client[method] as Function
        if (typeof f !== 'function') {
          return reject(new Error(`PAL client doesn't support "${method}"`))
        }
        f.call(
          client,
          params,
          (r: any) => {
            if (this.isMainInstance) {
              const end = Date.now()
              console.log(
                `PAL call success - method: ${method}, duration: ${end - start}ms, result:`,
                r,
              )
              ctx.pbx.pingActivityAt = end
            }
            resolve(r)
          },
          (err: any) => {
            if (this.isMainInstance) {
              const end = Date.now()
              console.log(
                `PAL call error - method: ${method}, duration: ${end - start}ms, error:`,
                err,
              )
              // a late timeout from an old connection must not dispose the new one (#41)
              if (client === this.client) {
                this.checkTimeoutToReconnectPbx(err, method)
              }
            }
            reject(err)
          },
        )
      })

    // emit to embed api
    const embedListeners: { [k in keyof Pbx]?: Function } = {}
    if (isEmbed) {
      embedApi.emit('pal', client)
      embedApi._palEvents?.forEach(k => {
        const listener = (...args: unknown[]) => {
          console.log(`Embed api emitting pal event ${k}`)
          embedApi.emit(`pal.${k}`, ...args)
        }
        embedListeners[k] = listener
        client[k] = listener
      })
    }
    const setListenerWithEmbed = <T extends keyof Pbx>(k: T, f: Pbx[T]) => {
      const listener = (...args: unknown[]) => {
        embedListeners[k]?.(...args)
        return (f as Function)(...args)
      }
      client[k] = listener as any
    }

    let resolveFn: Function | undefined = undefined
    const connected = new Promise<boolean>(r => {
      resolveFn = r
    })

    const newTimeoutPromise = () => {
      this.clearConnectTimeoutId()
      return new Promise<boolean>(resolve => {
        this.connectTimeoutId = BackgroundTimer.setTimeout(() => {
          resolve(false)
          resolveFn?.(false)
          resolveFn = undefined
          console.warn('PAL login connection timed out')
          // fix case already reconnected
          if (client === this.client) {
            this.disconnect()
          } else {
            client.close()
          }
        }, 10000)
      })
    }
    let rejectLoginFn: ((err: Error) => void) | undefined = undefined
    let socketOpened = false
    const loginKey = `${wsUri}|${a.pbxTenant}|${a.pbxUsername}`
    let waitingForMfaCode = false
    const login = new Promise<boolean>((resolve, reject) => {
      rejectLoginFn = reject
      this.logMainInstance('PAL login start')
      client.login(
        () => {
          this.logMainInstance('PAL login success')
          markDeviceTokenSignedIn(sentDeviceToken)
          clearClosedBeforeOpen(loginKey)
          resolve(true)
        },
        (err: any) => {
          this.logMainInstance('PAL login error:', err)
          // drop a dead device_token (else the code page never shows); match the text, as -2022 also means a wrong password
          if (/device_token/.test(String(err?.message))) {
            void ctx.account.clearDeviceToken(a).then(
              () => reject(err),
              () => reject(err),
            )
            return
          }
          if (
            a.pbxPasswordHash &&
            /Login failed/.test(String(err?.message ?? err))
          ) {
            reject(new PbxLoginRejectedError('pwhash refused'))
            return
          }
          reject(err)
        },
      )
      const socket = (client as unknown as { socket?: WebSocket }).socket
      socket?.addEventListener('open', () => {
        socketOpened = true
      })
    })

    // this.client cleared by disconnect() (e.g. account switch) also means stale —
    // events from this connect attempt must not update global state (BUG-1250)
    const isStaleClient = () => this.client !== client

    // listeners to be added after login successfully
    const listeners = {
      onClose: () => {
        if (isStaleClient()) {
          console.log('PBX guard debug: drop onClose from stale client')
          return
        }
        this.onClose()
      },
      onError: this.onError,
      notify_serverstatus: (e: PbxEvent['serverStatus']) => {
        // a stale client's "active" status would wrongly set pbxState=success while
        // pbx.client is already null/replaced, deadlocking SIP auth (BUG-1250)
        if (isStaleClient()) {
          console.log('PBX guard debug: drop serverstatus from stale client')
          return
        }
        this.onServerStatus(e)
      },
      notify_park: this.onPark,
      notify_callrecording: this.onCallRecording,
      notify_voicemail: (e: PbxEvent['voicemail']) => {
        // after an account switch this count would be shown as the new account's
        if (isStaleClient()) {
          console.log('PBX guard debug: drop voicemail from stale client')
          return
        }
        this.onVoicemail(e)
      },
      notify_status: this.onUserStatus,
      notify_pal: (e: PbxEvent['pal']) => {
        // the PBX sends ANOTHER_LOGIN to this app's own old session when it logs in again; acting on it
        // signs this device out of SIP and PBX
        if (isStaleClient()) {
          console.log('PBX guard debug: drop notify_pal from stale client')
          return
        }
        this.onUserLoginOtherDevices(e)
      },
    }
    Object.keys(listeners).forEach(k => {
      listeners[k] = this.wrapListenersWithLog(k, listeners[k])
    })

    // pending events received before login successfully
    const pendings = Object.keys(listeners).reduce(
      (m, k) => {
        m[k] = []
        return m
      },
      {} as { [k: string]: any[] },
    )
    // pending listeners before login successfully
    const pendingOnCloseOrError = (e?: any) => {
      if (isStaleClient()) {
        console.log(
          'PBX guard debug: drop pending close/error from stale client',
        )
        return
      }
      if (waitingForMfaCode) {
        waitingForMfaCode = false
        this.logMainInstance(
          `PAL closed while waiting for the MFA code: ${getWsFailureReason(e)}`,
        )
        void this.restartLoginAfterMfaDrop()
        return
      }
      resolveFn?.(false)
      resolveFn = undefined
      const reason = getWsFailureReason(e)
      if (reason) {
        this.logMainInstance(`PAL login closed before success: ${reason}`)
      }
      // the PBX answers HTTP 500 to a plain password sent with a dead device_token: drop the token and try once more without it, so the PBX asks for the code
      if (
        shouldDropDeviceTokenOn500({
          deviceToken: sentDeviceToken,
          pwhash: !!a.pbxPasswordHash,
          reason,
        }) &&
        rejectLoginFn
      ) {
        this.logMainInstance(
          'PAL login got HTTP 500 with a device token: drop the token and retry once',
        )
        const rejectFn = rejectLoginFn
        rejectLoginFn = undefined
        this.disconnect()
        void (async () => {
          try {
            await ctx.account.clearDeviceToken(a)
          } catch (err: any) {
            this.logMainInstance(
              `clear device token failed: ${err?.stack || err}`,
            )
          }
          rejectFn(new Error('device token dropped after HTTP 500'))
        })()
        return
      }
      if (isWsLoginRejected(e)) {
        rejectLoginFn?.(new PbxLoginRejectedError(reason))
        rejectLoginFn = undefined
        this.disconnect()
      }
      // Chrome hides the HTTP status of a refused handshake; without this the web retries a wrong password and the PBX blocks the client
      if (isWeb && e?.code === 1006 && !socketOpened && rejectLoginFn) {
        void this.probeServer(wsUri).then(isServerUp => {
          if (isStaleClient()) {
            return
          }
          const account = loginKey
          if (!isClosedBeforeOpenRejected({ account, serverUp: isServerUp })) {
            // the first close with the server up: end the login now, so it is
            // tried again without the wait for the connect timeout
            if (isServerUp) {
              rejectLoginFn?.(new Error('PAL login closed before open'))
              rejectLoginFn = undefined
              this.disconnect()
            }
            return
          }
          this.logMainInstance(
            'PAL login closed before open while the server is up: rejected',
          )
          rejectLoginFn?.(
            new PbxLoginRejectedError('closed before open, server up'),
          )
          rejectLoginFn = undefined
          this.disconnect()
        })
      }
    }
    const pendingOnServerStatus = (e: PbxEvent['serverStatus']) => {
      if (isStaleClient()) {
        console.log(
          'PBX guard debug: drop pending serverstatus from stale client',
        )
        return
      }
      if (!e?.status) {
        return
      }
      if (e.status === 'active') {
        resolveFn?.(true)
        resolveFn = undefined
      } else if (e.status === 'inactive') {
        resolveFn?.(false)
        resolveFn = undefined
      }
    }
    const pendingListeners = {
      onClose: pendingOnCloseOrError,
      onError: pendingOnCloseOrError,
      notify_serverstatus: pendingOnServerStatus,
    }
    // add listeners before login successfully
    // also add the event to pendings array
    Object.keys(listeners).forEach((k: any) => {
      setListenerWithEmbed(k, e => {
        pendings[k].push(e)
        pendingListeners[k]?.(e)
      })
    })

    try {
      await Promise.race([login, newTimeoutPromise()])
    } finally {
      this.clearConnectTimeoutId()
    }

    // disposed/replaced while logging in (e.g. account switch): close the socket to
    // avoid a zombie server session causing "login from another place" (BUG-1250)
    if (isStaleClient()) {
      console.log('PBX guard debug: close stale client after login')
      try {
        client.close()
      } catch {}
      return false
    }

    // in syncPnToken, isMainInstance = false
    if (!this.isMainInstance) {
      if (forSyncPnToken) {
        const syncMfaResult = await this.checkMFAForSyncPnToken(
          a,
          allowMfaPromptForPnSync,
        )
        if (syncMfaResult === 'stop') {
          this.connectStoppedByMfa = true
          return false
        }
      }
      const r = await Promise.race([connected, newTimeoutPromise()])
      this.clearConnectTimeoutId()
      return r
    }

    const mfaResult = await this.handleMFAAfterLogin()
    if (mfaResult) {
      waitingForMfaCode = true
      return true
    }

    const isConnected = async () => {
      const r = await Promise.race([connected, newTimeoutPromise()])
      this.clearConnectTimeoutId()
      return r
    }
    if (!(await isConnected())) {
      return false
    }
    // Server verified reachable for this host — lets a same-host account switch skip the
    // redundant probe (see skipProbeOnce) (BUG-1238).
    this.probeVerifiedUri = wsUri

    // check again webphone.pal.param.user
    if (!palParamUserReconnect) {
      // TODO:
      // any function get pbxConfig on this time may get undefined
      ctx.auth.pbxConfig = undefined
      await this.getConfig(true)
      const newPalParamUser = ctx.auth.pbxConfig?.['webphone.pal.param.user']
      if (newPalParamUser !== oldPalParamUser) {
        console.warn(
          `Attempt to reconnect due to mismatch webphone.pal.param.user after login: old=${oldPalParamUser} new=${newPalParamUser}`,
        )
        this.disconnect()
        return this.connect(a, true)
      }
    }

    // reset state
    ctx.call.parkNumbers = {}
    ctx.contact.clearTalkers()
    // call listeners using pendings then set
    Object.keys(listeners).forEach((k: any) => {
      pendings[k].forEach(e => listeners[k](e))
      setListenerWithEmbed(k, listeners[k])
    })

    this.startPingInterval()

    return true
  }

  // pal client direct event handlers
  private onClose = () => {
    this.emit('connection-stopped')
  }
  private onError = (err: Error) => {
    console.error('pbx.client.onError:', err)
  }
  private onServerStatus = (e: PbxEvent['serverStatus']) => {
    if (!e?.status) {
      return
    }
    if (e.status === 'active') {
      this.emit('connection-started')
    } else if (e.status === 'inactive') {
      this.emit('connection-stopped')
    }
  }
  // {"room_id":"282000000230","talker_id":"1416","time":1587451427817,"park":"777","status":"on"}
  // {"time":1587451575120,"park":"777","status":"off"}
  private onPark = (e: PbxEvent['park']) => {
    if (!e?.status) {
      return
    }
    // TODO:
    if (e.status === 'on') {
      this.emit('park-started', e.park)
    } else if (e.status === 'off') {
      this.emit('park-stopped', e.park)
    }
  }
  private onCallRecording = (e: PbxEvent['callRecording']) => {
    if (!e) {
      return
    }
    this.emit('call-recording', e)
  }
  private onVoicemail = (e: PbxEvent['voicemail']) => {
    if (!e) {
      return
    }
    this.emit('voicemail-updated', e)
  }
  private onUserStatus = (e: PbxEvent['userStatus']) => {
    if (!e) {
      return
    }
    switch (e.status) {
      case '14':
      case '2':
      case '36':
        return this.emit('user-talking', {
          user: e.user,
          talker: e.talker_id,
        })
      case '35':
        return this.emit('user-holding', {
          user: e.user,
          talker: e.talker_id,
        })
      case '-1':
        return this.emit('user-hanging', {
          user: e.user,
          talker: e.talker_id,
        })
      case '1':
        return this.emit('user-calling', {
          user: e.user,
          talker: e.talker_id,
        })
      case '65':
        return this.emit('user-ringing', {
          user: e.user,
          talker: e.talker_id,
          role: e.role,
          other: e.other_number,
        })
      default:
        return
    }
  }

  private onUserLoginOtherDevices = async (e: PbxEvent['pal']) => {
    if (!e) {
      return
    }
    if (e.code === 1 && e.message === 'ANOTHER_LOGIN') {
      ctx.auth.pbxLoginFromAnotherPlace = true

      const a = ctx.auth.getCurrentAccount()
      if (a) {
        console.log(
          'pbxLoginFromAnotherPlace debug: remove token for account ' +
            a.pbxUsername,
        )
        await ctx.pnToken.sync(a, { noUpsert: true })
      }

      if (!ctx.call.calls.length && !ctx.sip.phone?.getSessionCount()) {
        console.log(
          'pbxLoginFromAnotherPlace: no call is in progress, disconnect SIP and PBX',
        )
        ctx.authSIP.dispose()
        ctx.authPBX.dispose()
        // wait for the last device to complete syncing the token before allowing the current device to interact
        await waitTimeout(2500)
        ctx.auth.showMsgPbxLoginFromAnotherPlace = true
      }
    }
  }
  // Handle MFA after PAL login success (main instance only).
  // When MFA is enabled, the server runs in restricted mode and does NOT fire
  // notify_serverstatus until the client reconnects with a valid device_token.
  // Returns true if MFA is in progress (OTP needed) — caller should return early.
  private handleMFAAfterLogin = async (): Promise<boolean> => {
    ctx.auth.pbxConfig = undefined
    const pc = await this.getConfig(true)
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return false
    }
    const mfaSupported = isMFASupported(pc)
    const inMFA = ctx.account.isAccountInMFA(ca)
    if (!mfaSupported) {
      if (inMFA) {
        // PBX version < 3.18 — reset stale pending so navigation/calls are not blocked.
        await ctx.account.setMFAPending(ca, false)
      }
      return false
    }
    const data = ctx.account.findDataSync(ca)
    const connectedWithDeviceToken = data?.palParams?.['device_token']
    const isFreshLogin = ctx.auth.pbxFreshLogin
    const skipFreshLoginMFAWithDeviceToken =
      isEmbed &&
      !!connectedWithDeviceToken &&
      isFreshLogin &&
      ctx.account.consumeSkipFreshLoginMFAWithDeviceToken(ca)
    ctx.auth.pbxFreshLogin = false
    if (
      !connectedWithDeviceToken ||
      (isFreshLogin && !skipFreshLoginMFAWithDeviceToken) ||
      inMFA
    ) {
      await ctx.account.handleMFA(ca)
      if (ctx.auth.pbxState === 'stopped') {
        // this login is dead and checkTimeoutToReconnectPbx owns the retry; returning false here would let
        // AuthPBX mark a failure and disconnect the new login; the fresh-login MFA check must run again
        ctx.auth.pbxFreshLogin = isFreshLogin
        ctx.auth.pbxTotalFailure += 1
        return true
      }
      // Re-check: handleMFA may have changed state to IN_PROGRESS (OTP required).
      return ctx.account.isAccountInMFA(ca)
    }
    return false
  }

  private checkMFAForSyncPnToken = async (
    a: Account,
    allowMfaPrompt: boolean,
  ): Promise<SyncMfaResult> => {
    const debug = (reason: string, detail = '') =>
      console.log(
        `PN MFA debug: checkMFAForSyncPnToken user=${a.pbxUsername} reason=${reason}${detail}`,
      )
    const hasPendingPnToggle = () =>
      allowMfaPrompt &&
      ctx.account.pendingPnAccountId === a.id &&
      ctx.account.pendingPnEnabled !== undefined
    const applyPendingPnToggle = () => {
      if (!hasPendingPnToggle()) {
        return
      }
      a.pushNotificationEnabled = ctx.account.pendingPnEnabled as boolean
      a.pushNotificationEnabledSynced = false
      ctx.account.pendingPnAccountId = undefined
      ctx.account.pendingPnEnabled = undefined
      ctx.account.saveAccountsToLocalStorageDebounced()
    }
    const clearPendingPnToggle = () => {
      if (!hasPendingPnToggle()) {
        return false
      }
      ctx.account.pendingPnAccountId = undefined
      ctx.account.pendingPnEnabled = undefined
      return true
    }

    const pc = await this.getConfig(true)
    if (!isMFASupported(pc)) {
      debug('mfa-not-supported')
      applyPendingPnToggle()
      return 'continue'
    }
    if (ctx.mfa.isShowing(a.id)) {
      debug('mfa-already-showing')
      if (ctx.account.pendingPnEnabled === false) {
        applyPendingPnToggle()
        return 'continue'
      }
      if (clearPendingPnToggle()) {
        return 'stop'
      }
      return 'continue'
    }
    if (!ctx.account.accounts.some(acc => acc.id === a.id)) {
      debug('account-removed')
      if (clearPendingPnToggle()) {
        return 'stop'
      }
      return 'continue'
    }
    const data = ctx.account.findDataSync(a)
    if (data?.palParams?.['device_token']) {
      debug('has-device-token')
      applyPendingPnToggle()
      return 'continue'
    }
    if (ctx.account.isMFANotRequired(a)) {
      debug('mfa-not-required')
      applyPendingPnToggle()
      return 'continue'
    }
    if (!hasPendingPnToggle()) {
      if (data?.mfa?.required !== true) {
        debug('mfa-requirement-unknown')
        return 'continue'
      }
      debug(
        'not-user-toggle',
        ` allowMfaPrompt=${allowMfaPrompt} pendingAccountMatch=${
          ctx.account.pendingPnAccountId === a.id
        } pendingPnEnabled=${ctx.account.pendingPnEnabled}`,
      )
      return 'stop'
    }

    // BUG-1235 (R12): turning push OFF never needs OTP — apply the OFF state and
    // let syncPnToken run pnmanage(remove). Only turning ON triggers mfaStart.
    if (ctx.account.pendingPnEnabled === false) {
      debug('toggle-off')
      applyPendingPnToggle()
      return 'continue'
    }

    const palClient = this.client
    if (!palClient) {
      debug('no-pal-client')
      clearPendingPnToggle()
      return 'stop'
    }

    return this.runPnSyncMfaPrompt(a, palClient)
  }

  private runPnSyncMfaPrompt = async (
    a: Account,
    palClient: Pbx,
  ): Promise<SyncMfaResult> => {
    if (ctx.auth.signedInId && ctx.auth.signedInId !== a.id) {
      ctx.account.pendingPnAccountId = undefined
      ctx.account.pendingPnEnabled = undefined
      return 'stop'
    }

    ctx.mfa.palClient = {
      accountKey: getAccountUniqueId(a),
      client: palClient,
    }

    try {
      const started = await ctx.account.mfaStart(a)
      console.log(
        `PN MFA debug: mfaStart result user=${a.pbxUsername} result=${
          typeof started === 'object' ? JSON.stringify(started) : started
        }`,
      )
      // Consume the pending toggle regardless of mfaStart result so a failed
      // mfaStart doesn't leave pendingPnAccountId set for the next sync.
      const pnEnabled = ctx.account.pendingPnEnabled as boolean
      ctx.account.pendingPnAccountId = undefined
      ctx.account.pendingPnEnabled = undefined

      if (started === false) {
        return 'stop'
      }

      if (started === 'none') {
        a.pushNotificationEnabled = pnEnabled
        a.pushNotificationEnabledSynced = false
        ctx.account.saveAccountsToLocalStorageDebounced()
        return 'continue'
      }

      const errorMsg =
        typeof started === 'object' && 'error' in started
          ? started.error
          : undefined

      a.pushNotificationEnabled = !pnEnabled
      a.pushNotificationEnabledSynced = false
      ctx.account.saveAccountsToLocalStorageDebounced()

      await ctx.account.setMFAPending(a, true)

      if (ctx.auth.signedInId && ctx.auth.signedInId !== a.id) {
        await ctx.account.setMFAPending(a, false)
        return 'stop'
      }

      ctx.mfa.show(a.id, { skipReconnect: true, error: errorMsg })

      const ok = await ctx.mfa.waitComplete()
      if (!ok) {
        return 'stop'
      }
      await ctx.account.setMFAPending(a, false)
      ctx.account.upsertAccount({
        id: a.id,
        pushNotificationEnabled: pnEnabled,
      })
      return 'continue'
    } finally {
      if (ctx.mfa.palClient?.client === palClient) {
        ctx.mfa.palClient = undefined
      }
    }
  }

  private probeServer = (wsUri: string): Promise<boolean> =>
    new Promise<boolean>(resolve => {
      const testWs = new WebSocket(`${wsUri}?status=true`)
      let isResolved = false
      let timeoutId: number | undefined = undefined
      const cleanup = (result: boolean) => {
        if (isResolved) {
          return
        }
        isResolved = true
        if (timeoutId) {
          BackgroundTimer.clearTimeout(timeoutId)
        }
        try {
          testWs.close()
        } catch {}
        resolve(result)
      }
      timeoutId = BackgroundTimer.setTimeout(() => cleanup(false), 5000)
      testWs.onopen = () => cleanup(true)
      testWs.onerror = () => cleanup(false)
      testWs.onclose = e => cleanup(e.wasClean || e.code === 1000)
    })

  disconnect = () => {
    if (this.client) {
      this.logMainInstance('PAL client close')
      this.client.close()
      this.client = undefined
      console.log('PBX PN debug: pbx.client set to null in pbx.disconnect')
    }
    this.stopPingInterval()
    this.clearConnectTimeoutId()
  }
  private clearConnectTimeoutId = () => {
    if (this.connectTimeoutId) {
      BackgroundTimer.clearTimeout(this.connectTimeoutId)
      this.connectTimeoutId = 0
    }
  }
  getConfig = async (skipWait?: boolean) => {
    if (this.isMainInstance) {
      if (ctx.auth.pbxConfig) {
        return ctx.auth.pbxConfig
      }
      if (!skipWait) {
        await ctx.auth.waitPbx()
      }
    }
    if (!this.client) {
      return
    }

    const config = await this.client.call_pal('getProductInfo', {
      webphone: 'true',
    })

    if (!this.isMainInstance) {
      return config
    }

    BrekekeUtils.setPbxConfig(jsonSafe(parseCallParams(config)))

    ctx.auth.pbxConfig = config
    ctx.auth.setUserAgentConfig(config['webphone.http.useragent.product'])
    ctx.auth.setRecentCallsMax(config['webphone.recents.max'])

    // the custom page only load at the first time the tab is shown after you log in
    //    even after re-connected it, don't refresh it again
    // check all pages instead of [0] since the url is built lazily per page:
    //    re-parsing here would wipe the built url of the page being viewed
    //    and turn its webview into a blank screen
    const anyCustomPageBuilt = ctx.auth.listCustomPage.some(cp =>
      isCustomPageUrlBuilt(cp.url),
    )
    if (!anyCustomPageBuilt) {
      parseListCustomPage()
    }
    void ctx.auth.processPendingCustomPageEvents()

    // get resource line
    if (!isEmbed) {
      parseResourceLines(config['webphone.resource-line'])
    }

    const ca = ctx.auth.getCurrentAccount()
    if (ca) {
      ca.pbxRingtone = config['webphone.call.ringtone']
      ctx.account.saveAccountsToLocalStorageDebounced()
    }
    const d = await ctx.auth.getCurrentDataAsync()
    if (d) {
      const pp = d.palParams
      const deviceToken = pp?.device_token

      const p = parsePalParams(ctx.auth.pbxConfig)

      if (isMFASupported() && deviceToken) {
        p.device_token = deviceToken
      }

      d.palParams = p
      d.userAgent = ctx.auth.pbxConfig['webphone.useragent']
      d.pnExpires = ctx.auth.pbxConfig['webphone.pn_expires']
      ctx.account.updateAccountData(d)
      // iOS drops a push older than this while the app is closed
      const ca = ctx.auth.getCurrentAccount()
      if (isIos && ca) {
        RNCallKeep.setPnExpires({
          user: ca.pbxUsername,
          tenant: ca.pbxTenant,
          ms: Number(d.pnExpires) || 0,
        })
      }
    }

    return ctx.auth.pbxConfig
  }

  createSIPAccessToken = async (sipUsername: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }
    return this.client.call_pal('createAuthHeader', {
      username: sipUsername,
    })
  }

  getUsers = async (tenant: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }
    return this.client.call_pal('getExtensions', {
      tenant,
      pattern: '..*',
      limit: -1,
      type: 'user',
      property_names: ['name'],
    })
  }
  // the colleagues whose ringing calls this user may pick up: the members of the
  // user's call pickup group (user property defaultpickup = a group extension whose
  // phoneforward lists the members). Two reads once per connection, no retry.
  getPickupGroupMembers = async (tenant: string, user: string) => {
    if (!this.client) {
      return []
    }
    const [[group]] = await this.client.call_pal('getExtensionProperties', {
      tenant,
      extension: [user],
      property_names: ['defaultpickup'],
    })
    if (!group) {
      return []
    }
    const [[members]] = await this.client.call_pal('getExtensionProperties', {
      tenant,
      extension: [`${group}`],
      property_names: ['phoneforward'],
    })
    return `${members || ''}`
      .split(',')
      .map(m => m.trim())
      .filter(m => m && m !== user)
  }
  getExtraUsers = async (ids: string[]): Promise<PbxUser[] | undefined> => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    const ca = ctx.auth.getCurrentAccount()
    if (!this.client || !ca) {
      return
    }
    const res = await this.client.call_pal('getExtensionProperties', {
      tenant: ca.pbxTenant,
      extension: ids,
      property_names: ['name'],
    })
    return res.map((r, i) => ({
      id: ids[i],
      // server return "No permission." if id not exist
      name: Array.isArray(r) && typeof r[0] === 'string' ? r[0] : '',
    }))
  }

  // who is in a call room (a passed-on call: see utils/passedOn.ts)
  getTalkerInfo = async (tenant: string, roomId: string) => {
    if (!this.client?.call_pal) {
      return
    }
    return this.client.call_pal('getTalkerInfo', { tenant, room_id: roomId })
  }

  getPbxPropertiesForCurrentUser = async (tenant: string, userId: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }

    const [res] = await this.client.call_pal('getExtensionProperties', {
      tenant,
      extension: [userId],
      property_names: [
        'name',
        'p1_ptype',
        'p2_ptype',
        'p3_ptype',
        'p4_ptype',
        'pnumber',
        'language',
        'phoneappli.enable',
        'aiphone.nursecall.enable',
      ],
    })

    const pnumber = `${res[5]}`.split(',')

    const phones = [
      {
        id: pnumber[0],
        type: res[1],
      },
      {
        id: pnumber[1],
        type: res[2],
      },
      {
        id: pnumber[2],
        type: res[3],
      },
      {
        id: pnumber[3],
        type: res[4],
      },
    ]

    const lang = res[6]
    const userName = res[0]

    return {
      id: userId,
      name: userName,
      phones,
      language: lang,
      phoneappli: toBoolean(res?.[7]),
      aiphoneNurseCall: toBoolean(res?.[8]),
    }
  }

  getContacts = async ({
    search_text,
    offset,
    limit,
  }: {
    search_text: string
    offset: number
    limit: number
  }) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }
    const res = await this.client.call_pal('getContactList', {
      phonebook: '',
      search_text,
      offset,
      limit,
    })
    return res.map(contact => ({
      id: contact.aid,
      display_name: contact.display_name,
      phonebook: contact.phonebook,
      user: contact.user,
      shared: !contact?.user,
      info: {},
    }))
  }
  getPhonebooks = async () => {
    if (!this.client) {
      return
    }
    const res = await this.client.call_pal('getPhonebooks')
    return res?.filter(item => !item.shared) || []
  }
  getPhoneappliContact = async (tenant: string, user: string, tel: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }
    const res = this.palRequestWithRetry('getPhoneAppliContact', {
      tenant,
      user,
      tel,
    })
    return res.promise
  }
  getContact = async (id: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }

    const res = await this.client.call_pal('getContact', {
      aid: id,
    })

    res.info = res.info || {}
    return {
      id: res.aid,
      display_name: res.display_name,
      phonebook: res.phonebook,
      shared: toBoolean(res.shared),
      info: res.info,
    }
  }
  deleteContact = async (id: string[]) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }
    const res = await this.client.call_pal('deleteContact', {
      aid: id,
    })
    return res
  }
  setContact = async (contact: Phonebook) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }
    return this.client.call_pal('setContact', {
      aid: contact.id,
      phonebook: contact.phonebook,
      shared: contact.shared ? 'true' : 'false',
      display_name: contact.display_name,
      info: contact.info,
    })
  }

  getPbxToken = async (): Promise<{ token: string } | undefined> => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return
    }
    const res = await this.client.call_pal('getToken').catch(() => undefined)
    return res
  }

  getVoicemails = async () => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      throw new Error('No PBX connection')
    }
    return this.client.call_pal('getVoicemails', {})
  }
  deleteVoicemail = async (id: string) => {
    if (!this.client) {
      throw new Error('No PBX connection')
    }
    return this.client.call_pal('deleteVoicemails', { id })
  }
  // playing the sound does not change its status on the PBX: the app marks it read
  markVoicemailRead = async (id: string) => {
    if (!this.client) {
      throw new Error('No PBX connection')
    }
    // PBX 3.20 keeps 'read' as 'new'; 'saved' is the heard state it keeps
    return this.client.call_pal('modifyVoicemails', { id, status: 'saved' })
  }

  holdTalker = async (tenant: string, talker: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }

    if (!this.client) {
      return { promise: Promise.resolve(false), requestId: '' }
    }
    const res = this.palRequestWithRetry('hold', {
      tenant,
      tid: talker,
    })
    return res
  }

  unholdTalker = async (tenant: string, talker: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return { promise: Promise.resolve(false), requestId: '' }
    }
    const res = this.palRequestWithRetry('unhold', {
      tenant,
      tid: talker,
    })
    return res
  }

  startRecordingTalker = async (tenant: string, talker: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    await this.client.call_pal('startRecording', {
      tenant,
      tid: talker,
    })
    return true
  }

  stopRecordingTalker = async (tenant: string, talker: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    await this.client.call_pal('stopRecording', {
      tenant,
      tid: talker,
    })
    return true
  }

  transferTalkerBlind = async (
    tenant: string,
    talker: string,
    toUser: string,
  ) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    await this.client.call_pal('transfer', {
      tenant,
      user: toUser,
      tid: talker,
      mode: 'blind',
    })
    return true
  }

  transferTalkerAttended = async (
    tenant: string,
    talker: string,
    toUser: string,
  ) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    await this.client.call_pal('transfer', {
      tenant,
      user: toUser,
      tid: talker,
    })
    return true
  }

  joinTalkerTransfer = async (tenant: string, talker: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    await this.client.call_pal('conference', {
      tenant,
      tid: talker,
    })
    return true
  }

  stopTalkerTransfer = async (tenant: string, talker: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    await this.client.call_pal('cancelTransfer', {
      tenant,
      tid: talker,
    })
    return true
  }

  parkTalker = async (tenant: string, talker: string, atNumber: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    await this.client.call_pal('park', {
      tenant,
      tid: talker,
      number: atNumber,
    })
    return true
  }

  sendDTMF = async (signal: string, tenant: string, talker_id: string) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    await this.client.call_pal('sendDTMF', {
      signal,
      tenant,
      talker_id,
    })
    return true
  }

  pnmanage = async (d: PnParamsNew) => {
    if (this.isMainInstance) {
      await ctx.auth.waitPbx()
    }
    if (!this.client) {
      return false
    }
    const {
      pnmanageNew,
      command,
      service_id,
      device_id,
      device_id_voip,
      auth_secret,
      endpoint,
      key,
    } = d
    let application_id = isAndroid ? fcmApplicationId : bundleIdentifier
    let { username } = d
    if (!pnmanageNew && d.voip) {
      application_id += '.voip'
      username += '@voip'
    }
    await this.client.call_pal('pnmanage', {
      command,
      service_id,
      application_id,
      user_agent: ctx.auth.getUserAgentRaw(),
      username,
      device_id,
      device_id_voip,
      add_voip: pnmanageNew ? true : undefined,
      add_device_id_suffix: pnmanageNew ? true : undefined,
      auth_secret,
      endpoint,
      key,
    })
    return true
  }

  setWebPnToken = async (d: PnParams) =>
    this.pnmanage({
      ...d,
      command: PnCommand.set,
      service_id: PnServiceId.web,
    })
  removeWebPnToken = async (d: PnParams) =>
    this.pnmanage({
      ...d,
      command: PnCommand.remove,
      service_id: PnServiceId.web,
    })

  setFcmPnToken = async (d: PnParams) =>
    this.pnmanage({
      ...d,
      command: PnCommand.set,
      service_id: PnServiceId.fcm,
    })
  removeFcmPnToken = async (d: PnParams) =>
    this.pnmanage({
      ...d,
      command: PnCommand.remove,
      service_id: PnServiceId.fcm,
    })

  setApnsToken = async (d: PnParams) =>
    this.pnmanage({
      ...d,
      command: PnCommand.set,
      service_id: PnServiceId.apns,
    })
  removeApnsToken = async (d: PnParams) =>
    this.pnmanage({
      ...d,
      command: PnCommand.remove,
      service_id: PnServiceId.apns,
    })

  parseResourceLines = parseResourceLines
  parseListCustomPage = parseListCustomPage
  buildCustomPageUrl = buildCustomPageUrl
  rebuildCustomPageUrlNonce = rebuildCustomPageUrlNonce
  rebuildCustomPageUrlPbxToken = rebuildCustomPageUrlPbxToken
}

ctx.pbx = new PBX()
