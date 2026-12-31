import { debounce } from 'lodash'
import { action, observable } from 'mobx'
import { AppState } from 'react-native'

import { isCustomPageUrlBuilt } from '#/api/customPage'
import type {
  PbxCustomPage,
  PbxGetProductInfoRes,
  PbxResourceLine,
  UcBuddy,
  UcBuddyGroup,
  UcConfig,
} from '#/brekekejs'
import { bundleIdentifier, currentVersion, isIos, isWeb } from '#/config'
import { embedApi } from '#/embed/embedApi'
import type { Account, AccountUnique, RecentCall } from '#/stores/accountStore'
import {
  getAccountUniqueId,
  getLastSignedInId,
  saveLastSignedInId,
  toPhoneIndex,
} from '#/stores/accountStore'
import type { CallHistoryInfo } from '#/stores/addCallHistory'
import type { Call } from '#/stores/Call'
import { ctx } from '#/stores/ctx'
import { intl, intlDebug } from '#/stores/intl'
import { askLocalNetworkBeforeSignIn } from '#/stores/lanExplainStore'
import { RnAlert } from '#/stores/RnAlert'
import { RnAppState } from '#/stores/RnAppState'
import { RnStacker } from '#/stores/RnStacker'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { BrekekeUtils } from '#/utils/BrekekeUtils'
import { clearUrlParams, getUrlParams } from '#/utils/deeplink'
import type { UrlParams } from '#/utils/deeplink-parse'
import { toAccountSettings } from '#/utils/deeplink-parse'
import { deviceDetail, devicePlatform } from '#/utils/device'
import { forgetSignedInDeviceTokens } from '#/utils/deviceToken500'
import { isExpiredPnOfOtherAccount, isPnExpired } from '#/utils/expiredPn'
import { mergeLinkAuth } from '#/utils/linkAuth'
import type { ParsedPn, SipPn } from '#/utils/PushNotification-parse'
import { callsForRows } from '#/utils/recentRows'
import { recentCallMatches } from '#/utils/recentSearch'
import { toBoolean } from '#/utils/string'
import { waitForActiveAppState } from '#/utils/waitForActiveAppState'
import { waitTimeout } from '#/utils/waitTimeout'

// sign-out waits at most this long for held calls to be unheld before the BYE
const signOutUnholdMaxMs = 3000

export type ConnectionState =
  'stopped' | 'waiting' | 'connecting' | 'success' | 'failure'

type PendingCustomPageEvent = {
  key: string
  accountId: string
  createdAt: number
  completedPageIds: string[]
}

type CompletedCustomPageEvent = {
  key: string
  completedAt: number
}

const completedCustomPageEventDedupeTime = 60000
const pendingCustomPageEventExpirationTime = 5 * 60 * 1000

export class AuthStore {
  // observable: ConnectionBanner reads it (board recents-pbx-off)
  @observable accessor hasInternetConnected: boolean | null = null

  @observable accessor sipPn: Partial<SipPn> = {}
  // counts PAL logins; an app-made SIP key keeps the count it was made at
  pbxLoginSeq = 0

  pwhashNewAccountId = ''

  onPwhashRefused = async (ca: Account) => {
    if (ca.id !== this.pwhashNewAccountId) {
      return
    }
    this.pwhashNewAccountId = ''
    this.signOut()
    await ctx.account.removeAccount(ca.id)
    RnAlert.error({
      message: intlDebug`This link has expired`,
      note: intl`Ask your administrator for a new link.`,
    })
  }

  @observable accessor pbxState: ConnectionState = 'stopped'
  @observable accessor pbxTotalFailure = 0
  @observable accessor sipState: ConnectionState = 'stopped'
  @observable accessor sipTotalFailure = 0
  @observable accessor ucState: ConnectionState = 'stopped'
  @observable accessor ucTotalFailure = 0

  @observable accessor pbxLoginRejected = false
  @observable accessor pbxLoginFromAnotherPlace = false
  @observable accessor showMsgPbxLoginFromAnotherPlace = false
  @observable accessor ucLoginFromAnotherPlace = false
  @observable accessor ucMfaRejected = false

  @observable accessor pbxConnectedAt = 0
  // the account the sign-in form just signed in: a refused sign-in goes back to that form
  signInFromFormId = ''
  // when the next automatic connect try starts (pbx, sip or uc backoff), for the offline banner
  @observable accessor retryAt = 0
  @observable accessor pbxFreshLogin = false

  // for a while after the network returns, PBX and UC retry a failed sign-in in the background
  @observable accessor isNetworkReturnRetry = false
  private networkReturnTimer = 0
  @action retryInBackground = () => {
    BackgroundTimer.clearTimeout(this.networkReturnTimer)
    this.isNetworkReturnRetry = true
    this.networkReturnTimer = BackgroundTimer.setTimeout(
      action(() => {
        this.isNetworkReturnRetry = false
      }),
      2 * 60 * 1000,
    )
  }

  pbxShouldAuth = () =>
    this.getCurrentAccount() &&
    !this.pbxLoginFromAnotherPlace &&
    !this.pbxLoginRejected &&
    this.pbxState !== 'waiting' &&
    // pbx used to be held back while a PN sip token was pending ("wait until sip login
    // success or failure"), to give the PN sip login the whole pipe. That deadlocks a
    // killed-app PN call: the pbx (pal) session has to exist before the server accepts the
    // webphone wss connection, so sip retried and failed forever while sipState was never
    // 'failure' long enough for the AuthPBX debounce to fire. pbx now logs in in parallel.
    // Warm calls are unaffected: pbxState is already 'success' there, so the clause below
    // is false anyway.
    (this.pbxState === 'stopped' ||
      (this.pbxState === 'failure' &&
        // !this.pbxTotalFailure &&
        (this.isNetworkReturnRetry || RnAppState.currentState === 'active')) ||
      (this.pbxState === 'failure' &&
        this.sipState === 'success' &&
        RnAppState.currentState === 'background' &&
        ctx.call.calls.length))
  pbxConnectingOrFailure = () =>
    ['waiting', 'connecting', 'failure'].some(s => s === this.pbxState)

  sipShouldAuth = () =>
    this.sipState !== 'waiting' &&
    this.sipState !== 'connecting' &&
    this.sipState !== 'success' &&
    !this.pbxLoginFromAnotherPlace &&
    !ctx.call.calls.length &&
    !ctx.sip.phone?.getSessionCount() &&
    ((this.signedInId && this.sipPn.sipAuth) ||
      (this.pbxState === 'success' &&
        (this.sipState === 'stopped' ||
          (this.sipState === 'failure' &&
            // !this.sipTotalFailure &&
            RnAppState.currentState === 'active'))))
  sipConnectingOrFailure = () =>
    ['waiting', 'connecting', 'failure'].some(s => s === this.sipState)

  ucShouldAuth = () =>
    this.getCurrentAccount()?.ucEnabled &&
    !this.ucLoginFromAnotherPlace &&
    !this.ucMfaRejected &&
    !this.isSignInByNotification &&
    this.pbxState === 'success' &&
    this.ucState !== 'waiting' &&
    (this.ucState === 'stopped' ||
      (this.ucState === 'failure' &&
        // !this.ucTotalFailure &&
        (this.isNetworkReturnRetry || RnAppState.currentState === 'active')))
  ucConnectingOrFailure = () =>
    this.getCurrentAccount()?.ucEnabled &&
    ['waiting', 'connecting', 'failure'].some(s => s === this.ucState)

  isConnFailure = (): boolean => {
    if (this.pbxLoginFromAnotherPlace || this.ucLoginFromAnotherPlace) {
      return true
    }
    const states = [
      this.pbxState,
      this.sipState,
      this.getCurrentAccount()?.ucEnabled ? this.ucState : undefined,
    ].filter(s => s)
    return !states.includes('connecting') && states.includes('failure')
  }

  @observable accessor signedInId = ''
  lpcPromptIntent?: { id: string; at: number }

  getCurrentAccount = () =>
    ctx.account.accounts.find(a => a.id === this.signedInId)
  getCurrentData = () => ctx.account.findDataSync(this.getCurrentAccount())
  getCurrentDataAsync = () => {
    const ca = this.getCurrentAccount()
    return ca && ctx.account.findDataWithDefault(ca)
  }

  @observable accessor ucConfig: UcConfig | undefined
  @observable accessor pbxConfig: PbxGetProductInfoRes | undefined
  @observable accessor listCustomPage: PbxCustomPage[] = []
  @observable accessor activeCustomPageId: string | undefined
  @observable
  private accessor pendingCustomPageEvents: PendingCustomPageEvent[] = []
  private completedCustomPageEvents: CompletedCustomPageEvent[] = []
  private customPageBuildPromises: {
    [pageId: string]: Promise<boolean> | undefined
  } = {}
  private processingCustomPageEvents = false
  private customPageProcessRequested = false
  private customPageRuntimeVersion = 0

  getCustomPageById = (id: string) => this.listCustomPage.find(i => i.id == id)

  @action setCustomPages = (pages: PbxCustomPage[]) => {
    this.listCustomPage = pages
  }

  @action updateCustomPage = (cp: PbxCustomPage) => {
    this.listCustomPage = this.listCustomPage.map(page =>
      page.id === cp.id ? cp : page,
    )
  }

  private buildCustomPageUrl = async (pageId: string) => {
    const accountId = this.signedInId
    const runtimeVersion = this.customPageRuntimeVersion
    const page = this.getCustomPageById(pageId)
    if (!accountId || !page) {
      return false
    }
    const sourceUrl = page.url
    try {
      const url = await ctx.pbx.buildCustomPageUrl(sourceUrl)
      const current = this.getCustomPageById(pageId)
      if (
        this.signedInId !== accountId ||
        this.customPageRuntimeVersion !== runtimeVersion ||
        !current
      ) {
        return false
      }
      if (current.url !== sourceUrl) {
        return isCustomPageUrlBuilt(current.url)
      }
      if (!isCustomPageUrlBuilt(url)) {
        return false
      }
      this.updateCustomPage({ ...current, url })
      return true
    } catch (err) {
      console.error(`Failed to build custom page ${pageId}`, err)
      return false
    }
  }

  ensureCustomPageUrlBuilt = (pageId: string): Promise<boolean> => {
    const page = this.getCustomPageById(pageId)
    if (!page) {
      return Promise.resolve(false)
    }
    if (isCustomPageUrlBuilt(page.url)) {
      return Promise.resolve(true)
    }
    const pending = this.customPageBuildPromises[pageId]
    if (pending) {
      return pending
    }
    const promise = this.buildCustomPageUrl(pageId)
    this.customPageBuildPromises[pageId] = promise
    const clearPromise = () => {
      if (this.customPageBuildPromises[pageId] === promise) {
        delete this.customPageBuildPromises[pageId]
      }
    }
    // The Android JavaScriptCore version used by the app has no Promise.finally.
    void promise.then(clearPromise, clearPromise)
    return promise
  }

  reloadCustomPageWithNewToken = async (pageId: string) => {
    const page = this.getCustomPageById(pageId)
    if (!page) {
      return false
    }
    if (!isCustomPageUrlBuilt(page.url)) {
      return this.ensureCustomPageUrlBuilt(pageId)
    }
    const accountId = this.signedInId
    const sourceUrl = page.url
    const url = await ctx.pbx.rebuildCustomPageUrlPbxToken(sourceUrl)
    const current = this.getCustomPageById(pageId)
    if (
      this.signedInId !== accountId ||
      current?.url !== sourceUrl ||
      !isCustomPageUrlBuilt(url)
    ) {
      return false
    }
    this.updateCustomPage({ ...current, url })
    return true
  }

  private getIncomingCustomPages = () =>
    this.listCustomPage.filter(page => page.incoming === 'open')

  @action private removeExpiredCustomPageEvents = () => {
    const now = Date.now()
    this.pendingCustomPageEvents = this.pendingCustomPageEvents.filter(
      event => now - event.createdAt < pendingCustomPageEventExpirationTime,
    )
    this.completedCustomPageEvents = this.completedCustomPageEvents.filter(
      event => now - event.completedAt < completedCustomPageEventDedupeTime,
    )
  }

  @action queueIncomingCustomPageEvent = (
    eventId: string,
    accountId = this.signedInId,
  ) => {
    if (!eventId || !accountId) {
      return
    }
    this.removeExpiredCustomPageEvents()
    const key = `${accountId}:${eventId}`
    if (
      this.completedCustomPageEvents.some(event => event.key === key) ||
      this.pendingCustomPageEvents.some(event => event.key === key)
    ) {
      return
    }
    this.pendingCustomPageEvents = [
      ...this.pendingCustomPageEvents,
      { key, accountId, createdAt: Date.now(), completedPageIds: [] },
    ]
    console.log(
      `CustomPage debug: queue event key=${key} accountId=${accountId} signedInId=${this.signedInId}`,
    )
    BackgroundTimer.setTimeout(this.processPendingCustomPageEvents, 0)
  }

  @action private markCustomPageEventPageCompleted = (
    eventKey: string,
    pageId: string,
  ) => {
    this.pendingCustomPageEvents = this.pendingCustomPageEvents.map(event =>
      event.key === eventKey && !event.completedPageIds.includes(pageId)
        ? {
            ...event,
            completedPageIds: [...event.completedPageIds, pageId],
          }
        : event,
    )
  }

  private processCustomPageEventPage = async (
    eventKey: string,
    pageId: string,
  ) => {
    const event = this.pendingCustomPageEvents.find(
      item => item.key === eventKey,
    )
    if (!event || event.accountId !== this.signedInId) {
      return false
    }
    if (event.completedPageIds.includes(pageId)) {
      return true
    }
    const page = this.getCustomPageById(pageId)
    if (!page || page.incoming !== 'open') {
      this.markCustomPageEventPageCompleted(eventKey, pageId)
      return true
    }
    const wasBuilt = isCustomPageUrlBuilt(page.url)
    if (!(await this.ensureCustomPageUrlBuilt(pageId))) {
      return false
    }
    const currentEvent = this.pendingCustomPageEvents.find(
      item => item.key === eventKey,
    )
    const currentPage = this.getCustomPageById(pageId)
    if (
      !currentEvent ||
      currentEvent.accountId !== this.signedInId ||
      !currentPage ||
      !isCustomPageUrlBuilt(currentPage.url)
    ) {
      return false
    }
    if (wasBuilt) {
      const url = ctx.pbx.rebuildCustomPageUrlNonce(currentPage.url)
      this.updateCustomPage({ ...currentPage, url })
    }
    this.markCustomPageEventPageCompleted(eventKey, pageId)
    return true
  }

  @action private navigateForCustomPageEvent = (pages: PbxCustomPage[]) => {
    if (!pages.length) {
      return true
    }
    const stack = RnStacker.stacks[RnStacker.stacks.length - 1]
    if (!stack) {
      return false
    }
    if (stack.name === 'PageCustomPage') {
      return true
    }
    const page = pages[0]
    console.log(
      `CustomPage debug: navigate to page id=${page.id} signedInId=${this.signedInId}`,
    )
    this.activeCustomPageId = page.id
    ctx.nav.goToPageCustomPage({ id: page.id })
    return true
  }

  private processCustomPageEvent = async (event: PendingCustomPageEvent) => {
    const pages = this.getIncomingCustomPages()
    for (const page of pages) {
      if (!(await this.processCustomPageEventPage(event.key, page.id))) {
        return false
      }
    }
    return this.navigateForCustomPageEvent(pages)
  }

  @action private completeCustomPageEvent = (eventKey: string) => {
    this.pendingCustomPageEvents = this.pendingCustomPageEvents.filter(
      event => event.key !== eventKey,
    )
    this.completedCustomPageEvents = [
      ...this.completedCustomPageEvents,
      { key: eventKey, completedAt: Date.now() },
    ]
  }

  processPendingCustomPageEvents = async () => {
    this.customPageProcessRequested = true
    if (!this.pendingCustomPageEvents.length) {
      this.customPageProcessRequested = false
      return
    }
    this.removeExpiredCustomPageEvents()
    if (!this.pendingCustomPageEvents.length) {
      this.customPageProcessRequested = false
      return
    }
    if (
      this.processingCustomPageEvents ||
      !this.signedInId ||
      this.pbxState !== 'success' ||
      !this.pbxConfig
    ) {
      return
    }
    this.processingCustomPageEvents = true
    this.customPageProcessRequested = false
    try {
      let event = this.pendingCustomPageEvents[0]
      while (event) {
        if (event.accountId !== this.signedInId) {
          console.log(
            `CustomPage debug: skip stale event key=${event.key} eventAccount=${event.accountId} signedInId=${this.signedInId}`,
          )
          this.completeCustomPageEvent(event.key)
        } else if (await this.processCustomPageEvent(event)) {
          console.log(
            `CustomPage debug: processed event key=${event.key} signedInId=${this.signedInId}`,
          )
          this.completeCustomPageEvent(event.key)
        } else {
          break
        }
        event = this.pendingCustomPageEvents[0]
      }
    } finally {
      this.processingCustomPageEvents = false
      if (this.customPageProcessRequested) {
        BackgroundTimer.setTimeout(this.processPendingCustomPageEvents, 0)
      }
    }
  }

  private resetCustomPageRuntime = () => {
    this.customPageRuntimeVersion += 1
    this.listCustomPage = []
    this.activeCustomPageId = undefined
    this.pendingCustomPageEvents = []
    this.completedCustomPageEvents = []
    this.customPageBuildPromises = {}
    this.customPageProcessRequested = false
  }

  @observable accessor resourceLines: PbxResourceLine[] = []

  // user agent for sip pal client
  // TODO: check embed api, dont need to set BrekekeUtils since this in web only?
  getUserAgent = async (a: ParsedPn | AccountUnique) =>
    embedApi._pbxConfig['webphone.useragent'] || this._getUserAgent(a)
  _getUserAgent = async (a: ParsedPn | AccountUnique) => {
    const au = 'to' in a ? await ctx.account.findByPn(a) : a
    const d = await ctx.account.findData(au)
    if (d?.userAgent) {
      return d.userAgent
    }
    return this.getUserAgentRaw()
  }
  getUserAgentRaw = () => {
    const productId = ctx.global.productId
    const platform = devicePlatform()
    const detail = deviceDetail()
    return `${productId} for ${platform} ${currentVersion} (${detail}), ${bundleIdentifier}`
  }

  // user agent for http request such as iframe webview smart avatar...
  @observable private accessor userAgentConfig: string | undefined = undefined
  setUserAgentConfig = async (useragent: string | undefined) => {
    const isEnabled = useragent === undefined || toBoolean(useragent)
    if (!isEnabled) {
      BrekekeUtils.setUserAgentConfig('')
      return
    }
    const a = this.getCurrentAccount()
    if (!a) {
      return
    }
    const userAgent = await this.getUserAgent(a)
    BrekekeUtils.setUserAgentConfig(userAgent)
    this.userAgentConfig = userAgent
  }
  getUserAgentConfig = () =>
    embedApi._pbxConfig['webphone.http.useragent.product'] ||
    this.userAgentConfig

  isBigMode = () => this.pbxConfig?.['webphone.allusers'] === 'false'

  signIn = async (a?: Account, autoSignIn?: boolean) => {
    if (!a) {
      return false
    }
    // a sign out which still waits for an unhold would undo this sign in
    await this.signingOut
    const d = await ctx.account.findDataWithDefault(a)
    if (!a.pbxPassword && !a.pbxPasswordHash && !d.accessToken) {
      ctx.nav.goToPageAccountUpdate({ id: a.id, missingPassword: true })
      return true
    }
    // board v04-ask: Android 17 blocks a LAN PBX until allowed; explain first, then Android asks
    if (!autoSignIn) {
      await askLocalNetworkBeforeSignIn(a.pbxHostname)
    }

    // handle replace navSubMenus when login to make sure app will not auto open Phone Appli app
    if (
      a.navSubMenus?.length &&
      a.navSubMenus.some(item => item === 'recents' || item === 'phonebook')
    ) {
      const updatedNavSubMenus = a.navSubMenus.map(item => {
        if (item === 'recents') {
          return 'keypad'
        } else if (item === 'phonebook') {
          return 'users'
        } else {
          return item
        }
      })
      await ctx.account.upsertAccount({
        id: a.id,
        navSubMenus: updatedNavSubMenus,
      })
    }

    // Detect account switch using either signedInId OR mfa.accountId.
    // signInByNotification pre-clears signedInId before calling signIn, so
    // mfa.accountId is the reliable fallback to catch switches when the
    // previous account had an active MFA modal.
    const prevAccountId = this.signedInId || ctx.mfa.accountId
    if (this.signedInId && this.signedInId !== a.id) {
      this.resetPrevAccountConnection()
      await waitTimeout()
    }
    if (prevAccountId && prevAccountId !== a.id) {
      // Clear MFA state from previous account — all three are account-specific
      // and would cause stale-session bugs if carried over to the new account.
      ctx.account.keySessionMFA = ''
      ctx.account.setMFAPendingAfterCallsId('')
      ctx.mfa.reset()
    } else {
      // Same account re-sign-in — clear cancel state so waitMfaIfNeeded
      // and PN navigation are not blocked by a stale wasCancelled flag.
      ctx.mfa.clearCancelled()
    }

    this.signedInId = a.id
    this.lpcPromptIntent =
      !autoSignIn && !this.isSigningInByNotification
        ? { id: a.id, at: Date.now() }
        : undefined
    this.pbxConnectedAt = 0
    this.pbxFreshLogin = true
    // these belong to whoever was signed in before, which may be another account.
    // cleared unconditionally: signInByNotification pre-clears signedInId, so the
    // account-switch branch above does not run on the pn path. api/index only
    // re-reads the properties while this is empty
    this.userExtensionProperties = null
    console.log(
      '=======================================================================',
    )
    console.log(`signIn debug: account ${a.pbxUsername} signed in`)
    BrekekeUtils.setPhoneappliEnabled(!!this.phoneappliEnabled())
    BrekekeUtils.setAiphoneNurseCallEnabled(!!this.aiphoneNurseCallEnabled())
    if (!autoSignIn) {
      await saveLastSignedInId(getAccountUniqueId(a))
    }
    return true
  }

  // Clear signedInId first so auth reactions cannot reconnect the old account
  // while switching runtime PBX/SIP/UC state to the next account.
  @action private resetPrevAccountConnection = () => {
    ctx.call.stopDial()
    this.signedInId = ''
    this.lpcPromptIntent = undefined
    this.resetFailureState()
    // 'in use on another device' belongs to the old account: kept, the new one never connects
    this.pbxLoginFromAnotherPlace = false
    this.showMsgPbxLoginFromAnotherPlace = false
    this.ucLoginFromAnotherPlace = false
    this.pbxState = 'stopped'
    console.log('SIP PN debug: set sipState stopped account switch')
    this.sipState = 'stopped'
    this.ucState = 'stopped'
    this.sipPn = {}
    this.pbxConfig = undefined
    this.ucConfig = undefined
    this.resetCustomPageRuntime()
    ctx.call.clearVoicemailCount()
    this.pbxConnectedAt = 0
    this.pbxFreshLogin = false
    ctx.pbx.disconnect()
    ctx.sip.stopWebRTC()
    ctx.uc.disconnect()
  }

  autoSignInLast = async () => {
    const d = await getLastSignedInId()
    const a = await ctx.account.findByUniqueId(d.id)
    if (!a) {
      return false
    }
    await this.signIn(a, true)
    return true
  }
  autoSignInFirstAccount = async () => {
    const a = ctx.account.accounts?.[0]
    if (!a) {
      return false
    }
    await this.signIn(a, true)
    return true
  }
  autoSignInEmbed = async () => {
    if (await this.autoSignInLast()) {
      return
    }
    this.signIn(ctx.account.accounts[0])
  }

  signOut = () => {
    console.log(
      '=======================================================================',
    )
    console.log('signOut debug: autoStore.signOut')
    saveLastSignedInId(false)
    forgetSignedInDeviceTokens()
    this.signOutWithoutSaving()
  }
  private signingOut?: Promise<void>
  signOutWithoutSaving = () => {
    // a second sign out joins the one which still waits for an unhold
    if (!this.signingOut) {
      const done = () => {
        this.signingOut = undefined
      }
      this.signingOut = this.signOutAfterUnhold()
      this.signingOut.then(done, done)
    }
    return this.signingOut
  }
  private signOutAfterUnhold = async () => {
    // before the waits below: a redial must not go on from here
    ctx.call.stopDial()
    // hold is a pal hold on the PBX: a BYE on a held call ends only our leg and
    // the PBX calls us back for the held caller (hold recall), so the caller
    // stays up (QCon ISSMULTICALLS-058/059, run 2bccac19). unhold first, as the
    // hang up button does ("Always unhold before hangup"), and only then stop
    // sip and pal in resetState; bounded so sign-out never hangs
    const held = ctx.call.calls.filter(c => c.holding)
    if (held.length) {
      await Promise.race([
        // only held calls: a ringing call must keep the sign-out 480 (hangupWithUnhold sends 486)
        Promise.all(
          held.map(c =>
            c
              .hangupWithUnhold()
              .catch(err =>
                console.error(
                  'signOut debug: unhold before hangup failed:',
                  err,
                ),
              ),
          ),
        ),
        waitTimeout(signOutUnholdMaxMs),
      ]).catch(err =>
        console.error('signOut debug: unhold before hangup failed:', err),
      )
    }
    try {
      ctx.call.calls.forEach(c => {
        try {
          c.hangup()
        } catch (err) {
          // the session may have ended already
          console.error('signOut debug: hangup error:', err)
        }
      })
      ctx.call.endCallKeepAllCalls()
      BrekekeUtils.clearProcessedPnIds()
      this.resetState()
    } catch (err) {
      console.error('signOut debug: signOutWithoutSaving error:', err)
    }
    console.log('signOut debug: goToPageAccountSignIn')
    ctx.nav.goToPageAccountSignIn()
    console.log('signOut debug: goToPageAccountSignIn done')
  }
  @action private resetState = () => {
    ctx.call.stopDial()
    this.signedInId = ''
    this.lpcPromptIntent = undefined
    this.pbxState = 'stopped'
    console.log('SIP PN debug: set sipState stopped sign out')
    this.sipState = 'stopped'
    this.sipPn = {}
    ctx.sip.stopWebRTC()
    this.ucState = 'stopped'
    this.resetFailureStateIncludePbxOrUc()
    this.pbxConfig = undefined
    this.ucConfig = undefined
    this.resetCustomPageRuntime()
    ctx.user.clearStore()
    ctx.contact.clearStore()
    ctx.chat.clearStore()
    ctx.call.clearVoicemailCount()
    this.userExtensionProperties = null
    this.cRecentCalls = []
    this.rcPage = 0
    this.pbxConnectedAt = 0
    this.pbxFreshLogin = false
    ctx.account.setMFAPendingAfterCallsId('')
    ctx.account.keySessionMFA = ''
    ctx.mfa.signOutReset()
  }

  @action resetFailureState = () => {
    this.pbxLoginRejected = false
    this.ucMfaRejected = false
    this.resetRetryCounters()
  }
  // keeps pbxLoginRejected: a network return or a foreground is not a new password,
  // and one more login with the rejected one can get the client blocked
  @action resetRetryCounters = () => {
    this.pbxTotalFailure = 0
    this.sipTotalFailure = 0
    this.ucTotalFailure = 0
  }
  // offline banner Retry: try at once instead of waiting for the backoff
  @action retryNow = () => {
    this.resetRetryCounters()
    this.retryAt = 0
    if (this.pbxState !== 'success') {
      this.reconnectPbx()
    }
  }
  @action reconnectPbx = () => {
    this.resetFailureState()
    this.pbxState = 'stopped'
    ctx.authPBX.auth()
  }
  @action reconnectSip = () => {
    const count = ctx.sip.phone?.getSessionCount()
    if (count) {
      console.log(
        `SIP PN debug: can not reconnect sip due to ongoing sessions getSessionCount=${count} sipState=${this.sipState}`,
      )
      return
    }
    console.log('SIP PN debug: set sipState stopped reconnect')
    this.resetFailureState()
    this.sipState = 'stopped'
    ctx.authSIP.auth()
  }

  @action resetFailureStateIncludePbxOrUc = () => {
    this.resetFailureState()
    if (this.pbxLoginFromAnotherPlace) {
      this.pbxLoginFromAnotherPlace = false
      this.showMsgPbxLoginFromAnotherPlace = false
      ctx.authPBX.auth()
      ctx.auth.pbxConnectedAt = 0
    }
    if (this.ucLoginFromAnotherPlace) {
      this.ucLoginFromAnotherPlace = false
      ctx.authUC.auth()
    }
  }

  recentCallsMax: number = 200
  @observable accessor cRecentCalls: RecentCall[] = []
  // rows per page: more than a tall phone or tablet screen shows
  rcPerPage: number = 20
  rcPage: number = 0
  @observable accessor rcLoading: boolean = false
  @observable accessor rcCount: number = 0
  @observable accessor rcMissedOnly: boolean = false
  // recentCallsMax with default 200 and limit 1000
  setRecentCallsMax = async (max: number | string) => {
    const numericMax = Number(max)

    this.recentCallsMax =
      Number.isInteger(numericMax) && numericMax > 0
        ? Math.min(numericMax, 1000)
        : 200

    // update recentCalls if config recentCallsMax changed
    const d = await this.getCurrentDataAsync()
    if (!d) {
      return
    }
    if (d.recentCalls.length > this.recentCallsMax) {
      d.recentCalls.splice(this.recentCallsMax)
      this.rcCount = d.recentCalls.length
      ctx.account.saveAccountsToLocalStorageDebounced()
    }
  }

  rcFirstTimeLoadData = async () => {
    if (this.rcPage === 0) {
      this.rcLoading = true
      const d = this.getCurrentData()
      if (!d) {
        return
      }
      const filteredCalls =
        d?.recentCalls.filter(this.isMatchUserRecentCalls) || []
      this.cRecentCalls = filteredCalls.slice(
        0,
        callsForRows(filteredCalls, this.rcPerPage),
      )
      this.rcCount = filteredCalls.length
      this.rcLoading = false
    }
  }
  isMatchUserRecentCalls = (call: RecentCall) => {
    if (
      recentCallMatches(call, ctx.contact.callSearchRecents) &&
      (!this.rcMissedOnly || (call.incoming && !call.answered && !call.reason))
    ) {
      return call.id
    }
    return ''
  }
  rcSearchRecentCall = async () => {
    const d = this.getCurrentData()
    if (!d) {
      return
    }
    this.rcPage = 0
    this.rcLoading = true
    this.cRecentCalls = []
    const filteredCalls =
      d?.recentCalls.filter(this.isMatchUserRecentCalls) || []
    this.cRecentCalls = filteredCalls.slice(
      0,
      callsForRows(filteredCalls, this.rcPerPage),
    )
    this.rcCount = filteredCalls.length
    this.rcLoading = false
  }
  rcLoadMore = () => {
    this.rcLoading = true
    const d = this.getCurrentData()
    if (!d) {
      return
    }
    this.rcPage++
    // a page is rows, not calls: calls from one number on one day fold into one row
    const filteredCalls = d.recentCalls.filter(this.isMatchUserRecentCalls)
    this.cRecentCalls = filteredCalls.slice(
      0,
      callsForRows(filteredCalls, this.rcPerPage * (this.rcPage + 1)),
    )
    this.rcLoading = false
  }
  pushRecentCall = async (call: CallHistoryInfo) => {
    const d = await this.getCurrentDataAsync()
    if (!d) {
      return
    }

    d.recentCalls = [call, ...d.recentCalls]
    if (this.isMatchUserRecentCalls(call)) {
      this.cRecentCalls = [call, ...this.cRecentCalls]
    }
    if (d.recentCalls.length > this.recentCallsMax) {
      d.recentCalls.splice(this.recentCallsMax)
      this.cRecentCalls.splice(this.recentCallsMax)
    }
    this.rcCount = d.recentCalls.length
    ctx.account.saveAccountsToLocalStorageDebounced()
  }

  updatePartyNameRecentCall = async (
    fragment: Pick<Call, 'partyNumber' | 'partyName'>,
  ) => {
    const d = await this.getCurrentDataAsync()
    if (!d?.recentCalls?.length) {
      return
    }
    d.recentCalls
      .filter(c => c.partyNumber === fragment.partyNumber)
      .forEach(c => Object.assign(c, fragment))
    ctx.account.saveAccountsToLocalStorageDebounced()
  }

  savePbxBuddyList = async (pbxBuddyList: {
    screened: boolean
    users: (UcBuddy | UcBuddyGroup)[]
  }) => {
    const d = await this.getCurrentDataAsync()
    if (!d) {
      return
    }
    d.pbxBuddyList = pbxBuddyList
    ctx.account.saveAccountsToLocalStorageDebounced()
  }

  alreadyHandleDeepLinkMakeCall = false
  alreadyHandleDeepLinkCustomPage = false
  clearUrlParams = () => {
    this.alreadyHandleDeepLinkMakeCall = false
    this.alreadyHandleDeepLinkCustomPage = false
    clearUrlParams()
  }

  handleUrlParams = async () => {
    const urlParams = await getUrlParams()
    if (!urlParams) {
      return false
    }
    const { host, port, tenant, user } = urlParams
    const a = await ctx.account.findPartial({
      pbxUsername: user,
      pbxTenant: tenant,
      pbxHostname: host,
      pbxPort: port,
    })
    if (urlParams.customPageId) {
      return this.handleDeepLinkCustomPage(urlParams)
    }
    if (urlParams.number) {
      return this.handleDeepLinkMakeCall(urlParams, a)
    }
    return this.handleDeepLinkUpdateAccount(urlParams, a)
  }

  private handleDeepLinkCustomPage = async (urlParams: UrlParams) => {
    const { customPageId } = urlParams
    // prevent double navigate and check list account
    if (this.alreadyHandleDeepLinkCustomPage || !ctx.account.accounts.length) {
      return true
    }
    // discard if there is an active call to avoid disrupting call UI
    // do NOT set flag so user can retry after call ends
    if (ctx.call.calls.length || Object.keys(ctx.call.callkeepMap).length) {
      return true
    }
    this.alreadyHandleDeepLinkCustomPage = true

    const pageIndex = parseInt(customPageId!)
    if (!pageIndex || pageIndex < 1 || pageIndex > 4) {
      this.clearUrlParams()
      return true
    }
    const internalId = `webphone.custompage${pageIndex}`

    // if not signed in → auto sign-in first account
    if (!this.signedInId) {
      const success = await ctx.auth.autoSignInFirstAccount()
      if (!success) {
        this.clearUrlParams()
        return true
      }
    }

    const navigateToCustomPage = () => {
      const cp = ctx.auth.getCustomPageById(internalId)
      if (cp) {
        ctx.auth.activeCustomPageId = internalId
        ctx.nav.goToPageCustomPage({ id: internalId })
      }
      this.clearUrlParams()
    }

    await this.waitPbx()
    const currentCa = ctx.auth.getCurrentAccount()
    if (currentCa && ctx.account.isAccountInMFA(currentCa)) {
      const ok = await ctx.mfa.waitComplete()
      if (!ok) {
        this.clearUrlParams()
        return true
      }
    }

    navigateToCustomPage()
    return true
  }

  private handleDeepLinkMakeCall = async (
    urlParams: UrlParams,
    a: Awaited<ReturnType<typeof ctx.account.findPartial>>,
  ) => {
    const { host, port, tenant, user, number } = urlParams
    // prevent double start call and check list account
    if (this.alreadyHandleDeepLinkMakeCall || !ctx.account.accounts.length) {
      return true
    }
    this.alreadyHandleDeepLinkMakeCall = true

    // checking user login
    const isUserLoginValid = port && tenant && user && host
    // a link that needs another account signs out first, and sign-out ends
    // every call: never do that while a call is up, tell the user instead
    const needSwitch = isUserLoginValid
      ? !(this.signedInId && this.signedInId === a?.id)
      : !this.signedInId || this.signedInId !== ctx.account.accounts[0]?.id
    if (needSwitch && this.signedInId && this.hasCallUp()) {
      this.clearUrlParams()
      RnAlert.error({
        message: intlDebug`Cannot switch account during a call`,
      })
      return true
    }
    if (isUserLoginValid) {
      // checking user is current user or not
      if (!(this.signedInId && this.signedInId === a?.id)) {
        if (this.signedInId) {
          this.signOut()
        }
        const signed = a
          ? await this.signIn(a, true)
          : await ctx.auth.autoSignInFirstAccount()
        if (!signed) {
          this.clearUrlParams()
          return true
        }
      }
    } else {
      // checking current user is first account or user already login
      if (!this.signedInId || this.signedInId !== ctx.account.accounts[0]?.id) {
        if (this.signedInId) {
          this.signOut()
        }
        const success = await ctx.auth.autoSignInFirstAccount()
        if (!success) {
          this.clearUrlParams()
          return true
        }
      }
    }
    // checking phoneappli is enabled
    if (!ctx.auth.phoneappliEnabled()) {
      this.clearUrlParams()
      return true
    }
    await this.waitSip()
    // handle transfer call from deep link
    const cs = RnStacker.stacks[RnStacker.stacks.length - 1]
    if (
      ctx.call.calls.length &&
      (cs.name === 'PageCallTransferChooseUser' ||
        cs.name === 'PageCallTransferDial')
    ) {
      ctx.call.getOngoingCall()?.transferAttended(number!)
      this.clearUrlParams()
      return true
    }

    // make sure audio engine active before start call
    // https://stackoverflow.com/a/60572329/25021683
    if (isIos) {
      await waitForActiveAppState()
      await waitTimeout(100)
    }

    // handle start call
    ctx.call.startCall(number!)
    this.clearUrlParams()
    return true
  }

  private hasCallUp = () =>
    !!(
      ctx.call.calls.length ||
      Object.keys(ctx.call.callkeepMap).length ||
      ctx.sip.phone?.getSessionCount()
    )
  private confirmLinkNewAccount = (who: string) =>
    new Promise<boolean>(resolve => {
      RnAlert.prompt({
        title: intl`Add a new account?`,
        message: intl`A link wants to add this account and sign in to it: ${who}`,
        confirmText: intl`SIGN IN`,
        dismissText: intl`Cancel`,
        onConfirm: () => resolve(true),
        onDismiss: () => resolve(false),
      })
    })
  private handleDeepLinkUpdateAccount = async (
    urlParams: UrlParams,
    a: Awaited<ReturnType<typeof ctx.account.findPartial>>,
  ) => {
    const { _wn, host, phone_idx, port, tenant, user, password, pwhash } =
      urlParams
    const settings = toAccountSettings(urlParams)
    // handle deep link: update account (try to keep old logic)
    if (
      Object.keys(ctx.call.callkeepMap).length ||
      ctx.sip.phone?.getSessionCount() ||
      ctx.call.calls.length
    ) {
      return false
    }
    if (!tenant || !user) {
      return false
    }
    //
    let phoneIdx = parseInt(phone_idx)
    if (!phoneIdx || phoneIdx <= 0 || phoneIdx > 4) {
      phoneIdx = 4
    }
    if (a) {
      if (!a.pbxHostname) {
        a.pbxHostname = host
      }
      if (!a.pbxPort) {
        a.pbxPort = port
      }
      const hadPasswordHash = !!a.pbxPasswordHash
      const oldPasswordHash = a.pbxPasswordHash || ''
      const linkPasswordChanged = mergeLinkAuth(a, { password, pwhash })
      const authChanged =
        this.signedInId === a.id &&
        ((!!pwhash && pwhash !== oldPasswordHash) ||
          (!!password && !pwhash && hadPasswordHash) ||
          linkPasswordChanged)
      const d = await ctx.account.findDataWithDefault(a)
      if (_wn) {
        d.accessToken = _wn
      }
      // signIn only tears down the previous connection when the account id changes,
      // and neither pbxShouldAuth nor sipShouldAuth fires while both are 'success',
      // so a new phone index would otherwise never reach the live pbx/sip
      // registration. must be read before upsertAccount updates pbxPhoneIndex
      const reconnectForPhoneIndex =
        this.signedInId === a.id && toPhoneIndex(a.pbxPhoneIndex) !== phoneIdx
      const turnChanged =
        this.signedInId === a.id &&
        'turnAuto' in settings &&
        settings.turnAuto !== (a.turnAuto !== false)
      // pbxPhoneIndex must go through upsertAccount rather than be assigned on `a`
      // (the live stored account): upsertAccount compares it against the stored
      // value to remove the previous phone id's pn registration on the pbx. assign
      // it here and the change is invisible, the old phone id keeps pushing, and the
      // callkeep call the user answers can be the one with no sip session behind it.
      // must also run after d.accessToken above, that remove needs a credential
      await ctx.account.upsertAccount({
        ...settings,
        id: a.id,
        pbxPhoneIndex: `${phoneIdx}`,
      })
      if (a.pbxPassword || a.pbxPasswordHash || d.accessToken) {
        if (reconnectForPhoneIndex || turnChanged || authChanged) {
          this.resetPrevAccountConnection()
          await waitTimeout()
        }
        this.signIn(a)
      } else {
        ctx.nav.goToPageAccountUpdate({ id: a.id })
      }
      // Consume the deep link so resuming from background doesn't re-process it.
      this.clearUrlParams()
      return true
    }
    // a link from any web page or app must not add and sign in to a new pbx
    // (and send it our push token) without the user saying yes.
    // do not wait for the answer here: initApp awaits this and the full-screen
    // loading view stays on top of the question until initApp ends
    // return false: app start goes on (auto sign-in / start page) behind the prompt
    const name = `${user}@${host}`
    if (this.linkConfirmPending) {
      // the newest link of the account in question wins: it may hold a new password
      if (this.linkConfirmPending.name === name) {
        this.linkConfirmPending = { name, urlParams, phoneIdx }
        this.clearUrlParams()
      }
      return false
    }
    this.linkConfirmPending = { name, urlParams, phoneIdx }
    this.clearUrlParams()
    void this.confirmLinkNewAccount(name)
      .then(ok => {
        if (!ok) {
          return
        }
        // a call or push sign-in may have started while the prompt was open
        if (this.hasCallUp() || this.isSigningInByNotification) {
          RnAlert.error({
            message: intlDebug`Cannot switch account during a call`,
          })
          return
        }
        const l = this.linkConfirmPending!
        return this.addAccountFromLink(l.urlParams, l.phoneIdx)
      })
      .catch(console.error)
      // not .finally(): undefined in the release Promise
      .then(() => {
        this.linkConfirmPending = undefined
      })
    return false
  }
  private linkConfirmPending?: {
    name: string
    urlParams: UrlParams
    phoneIdx: number
  }
  private addAccountFromLink = async (
    urlParams: UrlParams,
    phoneIdx: number,
  ) => {
    const { host, port, tenant, user, password, pwhash } = urlParams
    const settings = toAccountSettings(urlParams)
    const newA = {
      ...ctx.account.genEmptyAccount(),
      ...settings,
      pbxTenant: tenant,
      pbxUsername: user,
      pbxPassword: password,
      pbxPasswordHash: pwhash || '',
      pbxHostname: host,
      pbxPort: port,
      pbxPhoneIndex: `${phoneIdx}`,
    }
    const d = await ctx.account.findDataWithDefault(newA)
    this.pwhashNewAccountId =
      newA.pbxPasswordHash && !newA.pbxPassword ? newA.id : ''
    ctx.account.upsertAccount(newA)
    if (newA.pbxPassword || newA.pbxPasswordHash || d.accessToken) {
      this.signIn(newA)
    } else {
      ctx.nav.goToPageAccountUpdate({ id: newA.id })
    }
  }

  @observable accessor isSignInByNotification = false
  clearSignInByNotification = debounce(
    () => {
      // clearSignInByNotification will activate UC login
      // we will only allow UC login when the app is active
      if (AppState.currentState !== 'active') {
        BackgroundTimer.setTimeout(this.clearSignInByNotification, 17)
      } else {
        this.isSignInByNotification = false
      }
    },
    10000,
    {
      maxWait: 15000,
    },
  )

  private isExpiredPnOfOtherAccount = async (n: ParsedPn) => {
    const acc = await ctx.account.findByPn(n)
    if (!acc) {
      return false
    }
    const d = await ctx.account.findData(acc)
    const user = this.getCurrentAccount()
    return isExpiredPnOfOtherAccount({
      expired: isPnExpired(n.time, d?.pnExpires, Date.now()),
      pnAccount: getAccountUniqueId(acc),
      userAccount: user
        ? getAccountUniqueId(user)
        : (await getLastSignedInId()).id,
    })
  }

  // Prevent concurrent signInByNotification calls that cause PBX stuck.
  // On Android, multiple onNotification events can fire for the same tap
  // (notification grouping, tray queue, app resume). On iOS, VoIP event +
  // callkeep didDisplayIncomingCall can fire for the same call PN. Both
  // lead to 2+ signIn(acc) running concurrently, racing on signedInId
  // pre-clear and PBX reconnect, leaving PBX stuck in "connecting".
  // Public so AuthSIP.authWithCheck can gate during account transition (BUG-1207).
  isSigningInByNotification = false
  // a refused push woke the app and nobody is signed in: the next open signs in
  private refusedPnSignIn = false
  takeRefusedPnSignIn = () => {
    const refused = this.refusedPnSignIn
    this.refusedPnSignIn = false
    return refused
  }

  @action signInByNotification = async (n: ParsedPn, isClickAction = false) => {
    // before the flag below: autoLogin is skipped while it is set, and a refused push
    // must not leave nobody signed in. the first check is sync, so the push of a
    // ringing call still takes the flag at once (BUG-1250)
    if (
      n.isCall &&
      !isClickAction &&
      isPnExpired(n.time, undefined, Date.now()) &&
      (await this.isExpiredPnOfOtherAccount(n))
    ) {
      console.log(
        `SIP PN debug: expired call pn of another account, do not switch pnId=${n.id}`,
      )
      if (!this.signedInId) {
        this.refusedPnSignIn = true
      }
      return
    }
    if (this.isSigningInByNotification) {
      console.log(
        `SIP PN debug: signInByNotification already in progress, skip pnId=${n.id}`,
      )
      return
    }
    this.isSigningInByNotification = true
    console.log(
      `SIP PN debug: signInByNotification pnId=${n.id} token=${n.sipPn.sipAuth}`,
    )
    try {
      // find account for the notification target
      const acc = await ctx.account.findByPn(n)
      if (!acc) {
        console.log('SIP PN debug: can not find account from notification')
        return
      }
      // switching account disposes sip while the session is still alive, so the call
      // is left in callStore with no phone to terminate it: hangup becomes a no-op in
      // both mini and fullscreen views and the far end never gets a BYE. same
      // invariant as sipShouldAuth: no sip teardown while a call exists
      if (
        this.signedInId &&
        this.signedInId !== acc.id &&
        ctx.call.hasAnyCall({ callkeepUuid: n.callkeepUuid, pnId: n.id })
      ) {
        console.log(
          `SIP PN debug: skip account switch during ongoing call pnId=${n.id}`,
        )
        return
      }
      this.sipPn = n.sipPn
      // use isSignInByNotification to disable UC auto sign in for a while
      if (n.isCall) {
        this.isSignInByNotification = true
        this.clearSignInByNotification()
      }
      this.resetFailureState()
      if (this.signedInId === acc.id) {
        return
      }
      // Dispose AuthSIP to prevent its reaction from firing during account switch.
      // Without this, the sipPn assignment above triggers sipShouldAuth reaction,
      // which calls authPnWithoutCatch while signedInId is being cleared/switched,
      // causing "Already signed out after long await" error.
      ctx.call.stopDial()
      ctx.authSIP.dispose()
      if (this.signedInId) {
        // Switching from a connected account: let the reconnect skip the redundant
        // same-host probe (connect() validates the host) (BUG-1238).
        ctx.pbx.skipProbeOnce = true
        // BUG-1257 regression: this PN-driven switch clears signedInId here, so
        // signIn()'s resetPrevAccountConnection guard (gated on signedInId) is
        // skipped and the previous account's custom-page runtime (built pages,
        // activeCustomPageId, pending events) leaks into the new account and shows
        // its custom page. Reset it explicitly before clearing signedInId.
        this.resetCustomPageRuntime()
        this.signedInId = ''
        ctx.call.clearVoicemailCount()
        await waitTimeout()
      }
      await this.signIn(acc)
    } finally {
      this.isSigningInByNotification = false
      if (!this.signedInId) {
        ctx.nav.goToPageIndex()
      }
    }
  }
  // once extension properties are read, they decide for both settings below: a fresh
  // false must beat the cached true, otherwise an extension that had it on keeps
  // behaving as on forever
  phoneappliEnabled = () =>
    !isWeb &&
    (this.userExtensionProperties
      ? this.userExtensionProperties.phoneappli
      : !!ctx.auth.getCurrentData()?.phoneappliEnabled)
  aiphoneNurseCallEnabled = () =>
    !isWeb &&
    (this.userExtensionProperties
      ? this.userExtensionProperties.aiphoneNurseCall
      : !!ctx.auth.getCurrentData()?.aiphoneNurseCallEnabled)
  @observable accessor userExtensionProperties: null | {
    id: string
    name: string
    language: string
    phoneappli: boolean
    aiphoneNurseCall: boolean
    phones: {
      id: string
      type: string
    }[]
  } = null

  reconnectAndWaitSip = async () => {
    ctx.auth.reconnectSip()
    await this.waitSip()
  }

  private wait = (
    fn: Function,
    name: 'pbxState' | 'sipState' | 'ucState',
    time = 10000,
  ) => {
    if (ctx.auth[name] === 'success') {
      fn(true)
      return
    }
    const at = Date.now()
    const id = BackgroundTimer.setInterval(() => {
      if (ctx.auth[name] === 'success') {
        BackgroundTimer.clearInterval(id)
        fn(true)
      } else if (Date.now() - at > time) {
        BackgroundTimer.clearInterval(id)
        fn(false)
      }
    }, 500)
  }

  waitPbx = (time?: number) => new Promise(r => this.wait(r, 'pbxState', time))
  waitSip = (time?: number) => new Promise(r => this.wait(r, 'sipState', time))
  waitUc = (time?: number) => new Promise(r => this.wait(r, 'ucState', time))
}

ctx.auth = new AuthStore()
